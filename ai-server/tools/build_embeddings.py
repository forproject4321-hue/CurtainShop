
# build_embeddings.py อ่าน product.image_url ทุกตัว สร้างเวกเตอร์ แล้วบันทึกลง vector_embedding (รันเองตอนเพิ่มสินค้า)
#สามารถรันซ้ำได้ ถ้าเพิ่มสินค้าใหม่่แต่มีเวกเตอร์เดิมแล้ว -> อัพเดตทับ แต่ถ้ายังไม่มีก็เพิ่มใหม่ ไม่มีแถวซ้ำ
#ไม่แตะเวกเตอร์รูป เอาแค่textก่อน!!!

import os
import sys

import psycopg
from dotenv import load_dotenv

from app.services.embedder import embed_text

#ค่าตั้งค่าใน .env
load_dotenv()
DATABASE_URL = os.environ["DATABASE_URL"].strip()  #เช่น "postgresql://user:pass@host:port/dbname"

#พิมพ์ข้อความที่ใช้สร้างเวกเตอร์ ยังไม่บันทึกลง DB เวลาล่มกลางทางจะได้ rollback ง่าย
DRY_RUN = "--dry-run" in sys.argv

#แปลงคำในหมวดแสงให้เป็นคำไทย ถ้าลูกค้าพิมพ์ตรง -> เจอ เช่น "sheer" -> "โปร่งแสง"
LIGHT_FILTER_LABEL = {
    "sheer": "โปร่งแสง แสงผ่านได้มาก มองเห็นวิวด้านนอก บางเบา ห้องสว่าง",
    "dimout": "กรองแสง แสงเข้าได้บางส่วน ลดแสงจ้า ห้องไม่มืดสนิท",
    "blackout": "ทึบแสง กันแสง 100% แสงไม่ลอดผ่าน ห้องมืดสนิท",
}

#รวมรายละเอียดของสินค้าเป็นข้อความเดียว (ชื่อ + หมวดแสง + หมวดวัสดุ) เพื่อให้โมเดลสร้างเวกเตอร์
def build_product_text(product: dict) -> str:
    """รวมทุกช่องที่บอกหน้าตา/การใช้งานของสินค้า เป็นข้อความหลายบรรทัด

    ตัวอย่าง:
        BK-102 ผ้าม่านกันแสงสีขาว →
            "BK-102 ผ้าม่านกันแสงสีขาว
            หมวด: ผ้าม่าน
            ...
            ระดับแสง: ทึบแสง (blackout)
            ..."

    ช่องที่ไม่ใส่ (ไม่ช่วยให้ค้นเจอ): type, unit_name, sell_account_code (รหัสบัญชี), images (ลิงก์รูป)
    """
    details = product["details"] or {}
    lines = [product["name"]]
    lines.append(f"หมวด: {product['category']}")
    lines.append(f"แคตตาล็อก: {product['catalog']}")

    #description มี 2 แบบใน DB -> ข้อความ, object เช่น {"color": "เทา", "material": "ผ้า"}
    description = product["description"]
    if isinstance(description, str) and description.strip() != "":
        lines.append(f"รายละเอียด: {description}")
    if isinstance(description, dict):
        for key, value in description.items():
            lines.append(f"{key}: {value}")

    #ช่องที่เป็นรายการ เช่น ["ขาว", "เทา"] -> "ขาว, เทา"
    if details.get("color"):
        lines.append(f"สี: {', '.join(details['color'])}")
    if details.get("tags"):
        lines.append(f"เหมาะกับ: {', '.join(details['tags'])}")

    light_filter = details.get("light_filter")
    if light_filter:
        thai_label = LIGHT_FILTER_LABEL.get(light_filter, light_filter)
        lines.append(f"ระดับแสง: {thai_label} ({light_filter})")

    if details.get("pattern_type"):
        lines.append(f"ประเภทลาย: {details['pattern_type']}")
    if details.get("pattern_name"):
        lines.append(f"ชื่อลาย: {details['pattern_name']}")
    if details.get("composition"):
        lines.append(f"เนื้อผ้า: {details['composition']}")
    if details.get("width_cm"):
        lines.append(f"หน้ากว้าง: {details['width_cm']} ซม.")
    if details.get("repeat_cm"):
        lines.append(f"ระยะลายซ้ำ: {details['repeat_cm']} ซม.")
    if details.get("care"):
        lines.append(f"การดูแล: {details['care']}")

    return "\n".join(lines)

# อ่านสินค้า -> สร้างเวคเตอร์ -> บันทึกลง DB
#   with psycopg.connect(...) = ถ้าจบปกติจะ commit ทั้งหมดทีเดียว
#   ถ้ามี error กลางทาง จะ rollback ทั้งหมด ฐานข้อมูลกลับเป็นเหมือนก่อนรัน
def main():
    with psycopg.connect(DATABASE_URL, connect_timeout=15) as conn:
        products = conn.execute(
            """select p.product_id, p.name, p.description, p.details,
                    cg.name as category, ct.name as catalog
                    from product p
                    join catalog ct on ct.catalog_id = p.catalog_id
                    join category cg on cg.category_id = ct.category_id
                order by p.product_id"""
        ).fetchall() #ติดตรงนี้ไว้นะเพราะสงสัยว่ามันจะได้อะไร

        update_count = 0
        insert_count = 0

        for row in products:
            product = {
                "product_id": row[0],
                "name": row[1],
                "description": row[2],
                "details": row[3],
                "category": row[4],
                "catalog": row[5],
            }
            text = build_product_text(product)

            if DRY_RUN:
                print(f"----- product_id {product['product_id']} ({len(text)} ตัวอักษร)")
                print(text)
                continue

            # str(list) → "[0.01, -0.03, ...]" ซึ่ง pgvector อ่านได้ แล้ว ::vector แปลงเป็นชนิด vector
            vector = str(embed_text(text))

            # มีแถว text ของสินค้านี้แล้ว = อัปเดตทับ (ไม่ต้องลบ ไม่ต้องมี unique)
            #   ใช้ %s เสมอ ห้ามต่อสตริงเข้าไปใน SQL (กัน SQL injection)
            result = conn.execute(
                """update vector_embedding
                        set vector_data = %s::vector
                        where product_id = %s and embedding_type = 'text'""",
                (vector, product["product_id"]),
            )

            if result.rowcount == 0:
                #ยังไม่มี = เพิ่มใหม่
                conn.execute(
                    """insert into vector_embedding (product_id, embedding_type, vector_data)
                        values (%s, 'text', %s::vector)""",
                    (product["product_id"], vector),
                )
                insert_count += 1
            else:
                update_count += 1

        if DRY_RUN:
            print(f"\n[dry-run] สินค้า {len(products)} ตัว ไม่ได้เขียนอะไรลงฐานข้อมูล")
        else:
            print(f"เสร็จ: อัปเดต {update_count} ตัว / เพิ่มใหม่ {insert_count} ตัว (จากสินค้า {len(products)} ตัว)")

if __name__ == "__main__":
    main()

# เรื่องที่ต้องบอกทีม (ข้อมูลสินค้า)
# สินค้า 3 ตัวข้อมูลน้อยมาก เช่น SH-201 ผ้าม่านโปร่งสีขาว มีแค่ชื่อ ไม่มี details เลย แถมอยู่ในแคตตาล็อก Blackout Collection ทั้งที่เป็นผ้าโปร่ง สินค้ากลุ่มนี้ AI จะค้นเจอยาก (ข้อความสั้นสุดแค่ 69 ตัวอักษร ส่วนตัวที่ข้อมูลครบยาวถึง 506) ถ้าร้านเติมข้อมูลให้ครบ แล้วรันสคริปต์ใหม่ ก็จะค้นเจอง่ายขึ้นเอง

# เก็บกวาดเล็กน้อย: โค้ดนี้ไม่ได้ใช้ไลบรารี pgvector เพราะส่งเวกเตอร์เป็นข้อความ "[...]" ตรงๆ จะลบออกจาก requirements.txt ก็ได้

