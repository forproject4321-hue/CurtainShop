#เปิดแอป FastAPI และเช็ก API_KEY
#   รัน: .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
#   ดูหน้าทดลอง: http://localhost:8000/docs

import os
import secrets

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import APIKeyHeader

from app.routers import embed, search


#อ่าน API_KEY จาก .env
load_dotenv()
API_KEY = os.environ["API_KEY"]  #เช่น "1234567890abcdef"

#กันลืมตั้งรหัส -> ถ้าAPI_KEY เป็นค่าว่าง จะไม่ให้รัน server เพระาใครก็เรียกได้
if API_KEY.strip() == "":
    raise ValueError("ยังไม่ได้ตั้ง API_KEY ใน .env")


# เช็กรหัสที่ฝั่งเว็บส่งมาใน header ชื่อ X-API-Key
# auto_error=False = ไม่ส่งรหัสมาก็ไม่ error เอง ให้ check_api_key() ตัดสินและตอบเป็นข้อความของเรา
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

def check_api_key(api_key: str | None = Depends(api_key_header)) -> None:
    """ผ่าน = ไม่คืนอะไร / ไม่ผ่าน = ตอบ 401 ทันที

    ตัวอย่าง:
        ส่งรหัสถูก        → ผ่าน
        ไม่ส่ง / ส่งผิด   → 401 "API key ไม่ถูกต้อง"
    """
    if api_key is None:
        raise HTTPException(status_code=401, detail="API key ไม่ถูกต้อง")

    #compare_digest เทียบรหัสไม่ให้เกิด Timing Attack (เพราะถ้าใช้ != API_KEY รหัสที่ผิดตั้งแต่ตัวแรกจะตอบกลับเร็วกว่า รหัสที่ถูกไป 5 ตัวแล้วค่อยผิด -> เดาได้)
    if not secrets.compare_digest(api_key.encode(), API_KEY.encode()):
        raise HTTPException(status_code=401, detail="API key ไม่ถูกต้อง")


#สร้างแอป แล้วต่อ router
#   dependencies=[...] = ทุก route ใน embed ต้องผ่าน check_api_key ก่อน 
app = FastAPI(title="CurtainShop AI Search")
app.include_router(embed.router, dependencies=[Depends(check_api_key)])
app.include_router(search.router, dependencies=[Depends(check_api_key)])  


#เช็กว่าเซิฟเวอร์ทำงานมั้ย (ไม่มีข้อมูลลับ)
@app.get("/health", tags=["ตรวจสอบสถานะ"])
def check_server_status():
    """เช็กว่าเซิฟเวอร์ทำงานมั้ย (ไม่มีข้อมูลลับ)

    ตัวอย่าง:
        → {"status": "ok"}
    """
    return {"status": "ok"}