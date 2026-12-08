# search.py มี POST /search/text รับข้อความลูกค้า ตอบกลับเป็นรายการสินค้าที่ใกล้เคียงที่สุด
#   ฝั่งเว็บเรียก API นี้ตัวเดียว ไม่ต้องเขียน SQL เวกเตอร์เอง

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from app.routers.embed import MAX_TEXT_LENGTH
from app.services.embedder import embed_text
from app.services.search import search_products

# จำนวนผลลัพธ์: ไม่ส่งมา = 20 / ขอได้มากสุด 50 (กันคนขอทีละหมื่นแถว)
DEFAULT_LIMIT = 20
MAX_LIMIT = 50

router = APIRouter()

#หน้าตาข้อมูลที่รับเข้า / ส่งออก
class SearchRequest(BaseModel):
    #ตัดช่องว่างหน้า-หลังก่อนตรวจ
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=MAX_TEXT_LENGTH) #คำค้นลูกค้า
    limit: int = Field(default = DEFAULT_LIMIT, ge=1, le=MAX_LIMIT) #จำนวนผลที่ต้องการ 1-50 ลำดับ

class SearchResult(BaseModel):
    product_id: int #จับคู่กับข้อมูลสินค้าที่เว็บมีอยู่แล้ว
    name: str #ชื่อสินค้า เอาไว้ดูตอนทดสอบ /docs
    score: float #ความคล้าย 0-1 ยิ่งใกล้ 1 ยิ่งตรง

class SearchResponse(BaseModel):
    results: list[SearchResult] #เรียงจากคะแนนมากสุดไปน้อยสุด


# POST /search/text
#   def ธรรมดา (ไม่ใช่ async) เพราะทั้ง embed_text() และการค้นฐานข้อมูลรอนาน
@router.post("/search/text", response_model=SearchResponse)
def search_text_endpoint(request: SearchRequest) -> SearchResponse:
    """ค้นหาสินค้าด้วยข้อความ

    ตัวอย่าง:
        {"text": "ผ้าทึบแสง", "limit": 2} →
            {"results": [{"product_id": 10, "name": "BK-105 ...", "score": 0.662}, {...}]}
        {"text": ""}               → 422 (ข้อความว่าง)
        {"text": "ผ้า", "limit": 0} → 422 (limit ต้อง 1–50)
    """
    vector = embed_text(request.text)
    results = search_products(vector, request.limit)
    return SearchResponse(results=results)
