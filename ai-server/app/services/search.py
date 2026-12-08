# search.py ค้นหาสินค้าใน DB จากเวกเตอร์ที่ใกล้ที่สุด
# ใช้คู่กับ embedder.py: ข้อความลูกค้า -> embed_text() -> search_product()

import os

import psycopg
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.environ["DATABASE_URL"].strip()

def search_products(vector: list[float], limit: int) -> list[dict]:
    """หาสินค้าที่เวกเตอร์ข้อความใกล้กับ vector ที่สุด เรียงจากคล้ายมากไปน้อย

    ตัวอย่าง:
        search_products(embed_text("ผ้าทึบแสง"), 3) →
            [{"product_id": 10, "name": "BK-105 ผ้าม่านกันแสงสีเทา", "score": 0.662}, ...]
    """

    # str(list) → "[0.01, -0.03, ...]" ซึ่ง pgvector อ่านได้
    vector_text = str(vector)

    #เปิดการเชื่อมต่อใหม่ทุกครั้งที่ค้นหา (ถ้าวันหลังช้า ค่อยเปลี่ยนเป็น connection pool)
    with psycopg.connect(DATABASE_URL, connect_timeout=15) as conn:
        # read_only = กันพลาด: ถ้าโค้ดนี้ไปเขียน/ลบอะไรโดยไม่ตั้งใจ ฐานข้อมูลจะไม่ยอม
        conn.read_only = True

        # <=> ระยะห่างแบบ cosine (0 = เหมือนกัน ยิ่งมากยิ่งต่าง) / score = 1 - ระยะห่าง (1 = เหมือนมาก)
        #   join catalog ... is_visible = ไม่ให้สินค้าในแคตตาล็อกที่ร้านซ่อนไว้โผล่มา
        #   ใช้ %s เสมอ ห้ามต่อสตริงเข้าไปใน SQL (กัน SQL injection)
        rows = conn.execute(
            """select p.product_id,
                        p.name,
                        1 - (ve.vector_data <=> %s::vector) as score
                 from vector_embedding ve
                 join product p  on p.product_id  = ve.product_id
                 join catalog ct on ct.catalog_id = p.catalog_id and ct.is_visible
                where ve.embedding_type = 'text'
                order by ve.vector_data <=> %s::vector
                limit %s""",
            (vector_text, vector_text, limit),
        ).fetchall()

    results = []
    for row in rows:
        results.append({
            "product_id": row[0],
            "name": row[1],
            "score": round(row[2], 3), #ปัดเหลือ 3 ตำแหน่งให้อ่านง่าย
        })
    return results