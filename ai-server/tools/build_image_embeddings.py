# build_image_embeddings.py โหลดรูปสินค้า (product.image_url) ทุกตัว สร้างเวกเตอร์รูป แล้วบันทึกลง vector_embedding
#   รันเองตอนเพิ่ม/เปลี่ยนรูปสินค้า:
#     .\.venv\Scripts\python.exe -m tools.build_image_embeddings --dry-run   # ลองโหลดรูปอย่างเดียว ไม่เขียน DB
#     .\.venv\Scripts\python.exe -m tools.build_image_embeddings             # บันทึกจริง
#   ต่างจาก build_embeddings.py: ลบเวกเตอร์รูปเก่า "ทั้งหมด" แล้วใส่ใหม่
#     เพราะเวกเตอร์รูปเดิมไม่รู้ว่ามาจากโมเดลไหน ถ้าสินค้าไหนโหลดรูปไม่ได้แล้วแถวเก่าค้างอยู่ จะถูกค้นเจอมั่ว

import io
import os
import sys
import urllib.request

import psycopg
from dotenv import load_dotenv
from PIL import Image

from app.services.image_embedder import embed_image

load_dotenv()
DATABASE_URL = os.environ["DATABASE_URL"].strip()
DRY_RUN = "--dry-run" in sys.argv

# Cloudflare (R2) บล็อกชื่อเริ่มต้น "Python-urllib" ว่าเป็นบอท → 403 เลยต้องตั้งชื่อเอง
USER_AGENT = "CurtainShop-AI/1.0"
DOWNLOAD_TIMEOUT = 15  # วินาที

def download_image(url: str) -> Image.Image:
    """โหลดรูปจากลิงก์ (โหลดไม่ได้ หรือไฟล์ไม่ใช่รูป → error ให้คนเรียกจัดการ)
    ตัวอย่าง:
        ".../swatches/BK-102.jpg"        → รูป
        "https://example.com/bk-101.jpg" → error (404)
    """
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=DOWNLOAD_TIMEOUT) as response:
        image = Image.open(io.BytesIO(response.read()))
        # อ่านรูปให้ครบตอนนี้เลย ไฟล์เสียจะได้ error ตรงนี้ ไม่ไปพังตอนสร้างเวกเตอร์
        image.load()
        return image

def main():
    # ขั้น 1: อ่านรายการสินค้าที่มีลิงก์รูป
    with psycopg.connect(DATABASE_URL, connect_timeout=15) as conn:
        products = conn.execute(
            """select product_id, name, image_url
                from product
                where image_url is not null and image_url <> ''
                order by product_id
            """
        ).fetchall()

    # ขั้น 2: โหลดรูป + สร้างเวกเตอร์ (ยังไม่แตะ DB ถ้าพังกลางทาง DB ไม่เปลี่ยนเลย)
    vectors = []  # [(product_id, "[0.01, -0.03, ...]"), ...]
    failed = []   # ["BK-101 ผ้าม่านกันแสงสีเทา: HTTP Error 404: Not Found", ...]

    for product_id, name, image_url in products:
        try:
            image = download_image(image_url)
        except Exception as error:
            # รูปเดียวเสีย ไม่ให้ทั้งสคริปต์หยุด จดไว้แล้วข้ามไป
            failed.append(f"{name}: {error}")
            continue

        if DRY_RUN:
            print(f"✓ {name} ({image.width}×{image.height})")
            continue

        # str(list) → "[0.01, -0.03, ...]" ซึ่ง pgvector อ่านได้
        vectors.append((product_id, str(embed_image(image))))
        print(f"✓ {name}")

    print(f"\nสินค้ามีลิงก์รูป {len(products)} ตัว / โหลดไม่ได้ {len(failed)} ตัว")
    for message in failed:
        print(f"  ✗ {message}")


    if DRY_RUN:
        print("[dry-run] ไม่ได้เขียนอะไรลงฐานข้อมูล")
        return

    # กันพลาด: ถ้าโหลดไม่ได้สักรูป (เช่น โดนบล็อก 403 หมด) ห้ามเขียน ไม่งั้นจะลบของเก่าทิ้งแล้วไม่มีอะไรใส่แทน
    if len(vectors) == 0:
        print("ไม่มีรูปไหนโหลดได้เลย → ไม่เขียนฐานข้อมูล")
        return


    # ขั้น 3: ลบของเก่าทั้งหมด → ใส่ของใหม่ ใน transaction เดียว
    #   with psycopg.connect(...) = จบปกติ commit ทีเดียว / error กลางทาง rollback (ของเก่ายังอยู่ครบ)
    #   ใช้ %s เสมอ ห้ามต่อสตริงเข้าไปใน SQL (กัน SQL injection)
    with psycopg.connect(DATABASE_URL, connect_timeout=15) as conn:
        deleted = conn.execute("delete from vector_embedding where embedding_type = 'image'").rowcount
        for product_id, vector in vectors:
            conn.execute(
                            """insert into vector_embedding (product_id, embedding_type, vector_data)
                            values (%s, 'image', %s::vector)""",
                            (product_id, vector),
                        )
    print(f"เสร็จ: ลบเวกเตอร์รูปเก่า {deleted} แถว / เพิ่มใหม่ {len(vectors)} แถว")

if __name__ == "__main__":
    main()