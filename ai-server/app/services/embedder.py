#embedder.py แปลงข้อความเป็นเวกเตอร์ด้วยโมเดล BGE-M3
#ใช้ที่ API ค้นหา (ข้อความของลูกค้า) / tools/build_embeddings.py (ข้อความของสินค้า)
#ทั้งสองตัวต้องใช้ฟังก์ชันเดียวกัน ไม่งั้นจะเทียบเวกเตอร์ท input -> database ไม่ได้

import os
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer

#อ่านค่าการตั้งค่าจาก .env
load_dotenv()

TEXT_MODEL_NAME = os.environ["TEXT_MODEL_NAME"] #เช่น "BAAI/bge-m3"
EMBEDDING_DIM = int(os.environ["EMBEDDING_DIM"]) #เช่น 1024
DEVICE = os.environ.get("DEVICE", "cpu")

#โหลดโมเดลครั้งเดียวตอนเริ่มโปรแกรม (ไม่โหลดซ้ำทุก request) ครั้งแรกจะช้าเพราะต้องโหลดโมเดลลง GPU/CPU
print(f"กำลังโหลดโมเดล {TEXT_MODEL_NAME} บน {DEVICE} ...")
model = SentenceTransformer(TEXT_MODEL_NAME, device=DEVICE)

#เช็คว่าโมเดลกับเวกเตอร์ในฐานข้อมูลตรงกัน (EMBEDDING_DIM) ถ้าไม่ตรงกันจะเกิด error ตอนเทียบเวกเตอร์
model_dim = model.get_embedding_dimension()
if model_dim != EMBEDDING_DIM:
    raise ValueError(
        f"โมเดล {TEXT_MODEL_NAME} ให้เวกเตอร์ขนาด {model_dim} "
        f"แต่ EMBEDDING_DIM ใน .env ตั้งไว้ {EMBEDDING_DIM}"
    )
print("โหลดโมเดลเสร็จ")

#แปลงข้อความเป็นเวกเตอร์
def embed_text(text: str) -> list[float]:
    """แปลงข้อความ 1 ข้อความเป็นเวกเตอร์

    ตัวอย่าง:
        "ผ้าม่านสีเทา ทึบแสง" → [0.012, -0.034, ...] (ยาว 1024 ตัว)
    """
    vector = model.encode(text, normalize_embeddings=True)
    #.tolist() แปลง numpy array เป็น list เพื่อให้ FastAPI แปลงเป็น JSON ได้ จะได้บันทึกลง DB ได้
    return vector.tolist()

#ทดลองรันไฟล์นี้โดยตรง (ไม่ใช่ผ่าน FastAPI) เพื่อดูว่า embed_text() ทำงานได้หรือไม่
if __name__ == "__main__":
    query = embed_text("ผ้าม่านสีขาว แสงลอดได้")
    blackout = embed_text("ผ้าม่าน blackout ทึบแสง 100%")
    sheer = embed_text("ผ้าม่านโปร่งแสง บางเบา แสงลอดผ่าน")

    print("ขนาดเวกเตอร์:", len(query))
    print("ตัวเลข 5 ตัวแรก:", query[:5])

    #dot product -> ผลลัพธ์ใกล้เคียง 1.0 = คล้ายกันมาก, ใกล้ 0 = ไม่คล้ายกัน
    score_blackout = sum(a * b for a, b in zip(query, blackout))
    score_sheer = sum(a * b for a, b in zip(query, sheer))
    print(f"คำค้น vs ทึบแสง:   {score_blackout:.3f}")
    print(f"คำค้น vs โปร่งแสง: {score_sheer:.3f}")

    #รอรหัสDB
