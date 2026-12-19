# search.py มี POST /search/text รับข้อความลูกค้าและ POST /search/image (รับรูป) ตอบกลับเป็นรายการสินค้าที่ใกล้เคียงที่สุด
#   ฝั่งเว็บเรียก API นี้ตัวเดียว ไม่ต้องเขียน SQL เวกเตอร์เอง

import io

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field

from app.routers.embed import MAX_TEXT_LENGTH
from app.services.embedder import embed_text
from app.services.image_embedder import embed_image

from app.services.search import search_products


# จำนวนผลลัพธ์: ไม่ส่งมา = 20 / ขอได้มากสุด 50 (กันคนขอทีละหมื่นแถว)
DEFAULT_LIMIT = 20
MAX_LIMIT = 50

# รูปจากมือถือปกติ 2–5 MB / กันคนส่งไฟล์ยักษ์มาให้เซิร์ฟเวอร์อ่านจนค้าง
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB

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
    results = search_products(vector, "text", request.limit)
    return SearchResponse(results=results)


# POST /search/image
#   รับเป็นฟอร์มอัปโหลดไฟล์ (multipart/form-data) ไม่ใช่ JSON เพราะต้องส่งไฟล์รูป
#   def ธรรมดา (ไม่ใช่ async) เหตุผลเดียวกับ /search/text: embed_image() และการค้น DB รอนาน
@router.post("/search/image", response_model=SearchResponse)
def search_image_endpoint(
    image: UploadFile = File(description="รูปลายผ้าที่ลูกค้าถ่าย/เลือก (jpg, png, webp)"),
    limit: int = Form(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
) -> SearchResponse:
    """ค้นหาสินค้าด้วยรูป

    ตัวอย่าง:
        รูป BK-102.jpg              → {"results": [{"product_id": 7, "name": "BK-102 ...", "score": 1.0}, ...]}
        ไฟล์ .txt / รูปเสีย          → 400 "ไฟล์นี้ไม่ใช่รูป หรือรูปเสีย"
        รูปใหญ่เกิน 10 MB           → 413
    """
    # อ่านแค่ 10 MB + 1 ไบต์: ถ้าได้เกิน 10 MB แปลว่าไฟล์ใหญ่เกิน ไม่ต้องอ่านทั้งไฟล์ให้เปลือง
    data = image.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="รูปใหญ่เกิน 10 MB")

    # เปิดเป็นรูปจริงๆ ไม่เชื่อนามสกุลไฟล์ที่ส่งมา (ตั้งชื่อ .jpg แต่ข้างในไม่ใช่รูปก็ได้)
    try:
        picture = Image.open(io.BytesIO(data))
        picture.load()
    except (UnidentifiedImageError, OSError):
        raise HTTPException(status_code=400, detail="ไฟล์นี้ไม่ใช่รูป หรือรูปเสีย")

    vector = embed_image(picture)
    results = search_products(vector, "image", limit)
    return SearchResponse(results=results)