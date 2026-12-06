# embed.py มี POST /embed/text ตอบกลับเป็นเวกเตอร์ (ทำในขั้นที่ 3)
# ฝั่งเว็บเอาเวกเตอร์ที่ได้ไปค้นหาในฐานข้อมูล (หาเวกเตอร์ที่ใกล้เคียงที่สุดเพื่อแนะนำสินค้าให้ลุกค้า)

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from app.services.embedder import embed_text

#ข้อความยาวสุดที่สามารถรับได้ (เกินกว่านี้จะตัดออก) กันคนมาใส่ข้อความยาวๆ เพื่อให้ server ทำงานหนักเกินไป + มันเปลือง
MAX_TEXT_LENGTH = 200

router = APIRouter()

#หน้าตาข้อมลูที่สรับเข้า-ส่งออก
class TextRequest(BaseModel):
    #ตัดช่องว่างหน้า-หลังออกก่อนตรวจ เช่น "  ผ้าสีเทา  " → "ผ้าสีเทา"    model_config = ConfigDict(str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=MAX_TEXT_LENGTH) #ข้อความที่จะแปลงเป็นเวกเตอร์

class VectorResponse(BaseModel):
    vector: list[float] #เวกเตอร์ 1024 ตัว

# POST /embed/text
# ไม่ใช้ async embed_text() ใช้การ์ดจอคิดนาน ถ้าเป็น def ธรรมดา FastAPI จะแยกไปทำในอีกเธรด
@router.post("/embed/text", response_model=VectorResponse)
def embed_text_endpoint(request: TextRequest):
    """แปลงข้อความเป็นเวกเตอร์

    ตัวอย่าง:
        {"text": "ผ้าม่านสีเทา ทึบแสง"} → {"vector": [0.012, -0.034, ...]}
        {"text": ""}                     → 422 (ข้อความว่าง)
    """
    vector = embed_text(request.text)
    return VectorResponse(vector=vector)
