# image_embedder.py แปลงรูปเป็นเวกเตอร์ด้วยโมเดล OpenCLIP
# ใช้ที่ API ค้นด้วยรูป (รูปที่ลูกค้าถ่าย) / tools/build_image_embeddings.py (รูปสินค้า)
# ทั้งสองที่ต้องใช้ฟังก์ชันนี้ตัวเดียวกัน ไม่งั้นเวกเตอร์เทียบกันไม่ได้
# เวกเตอร์รูปเป็นคนละ "ภาษา" กับเวกเตอร์ข้อความ (embedder.py) ห้ามเอามาเทียบกัน

import os

import open_clip
import torch
from dotenv import load_dotenv
from PIL import Image


load_dotenv()

IMAGE_MODEL_NAME = os.environ["IMAGE_MODEL_NAME"]  # เช่น "ViT-H-14" (โครงสร้างโมเดล)
IMAGE_PRETRAINED = os.environ["IMAGE_PRETRAINED"]  # เช่น "laion2b_s32b_b79k" (ชุดน้ำหนักที่ฝึกมาแล้ว)
EMBEDDING_DIM = int(os.environ["EMBEDDING_DIM"])   # 1024 ต้องตรงกับ vector(1024) ใน DB
DEVICE = os.environ.get("DEVICE", "cpu")

# การ์ดจอ: fp16 (ตัวเลขครึ่งขนาด) กินหน่วยความจำครึ่งเดียว ~2 GB ผลแทบไม่ต่าง
# CPU: ใช้ fp32 เพราะ CPU คำนวณ fp16 ช้า/ไม่รองรับ
if DEVICE == "cuda":
    PRECISION = "fp16"
    DTYPE = torch.float16
else:
    PRECISION = "fp32"
    DTYPE = torch.float32

# โหลดโมเดลครั้งเดียวตอนเริ่มโปรแกรม (ครั้งแรกสุดต้องดาวน์โหลด ~4 GB)
#   preprocess = ตัวเตรียมรูป: ย่อ/ครอปเป็น 224×224 แล้วแปลงเป็นตัวเลขแบบที่โมเดลต้องการ
print(f"กำลังโหลดโมเดลรูป {IMAGE_MODEL_NAME} ({IMAGE_PRETRAINED}) บน {DEVICE} ...")
model, _, preprocess = open_clip.create_model_and_transforms(
    IMAGE_MODEL_NAME, pretrained=IMAGE_PRETRAINED, device=DEVICE, precision=PRECISION
)
model.eval()  # โหมดใช้งาน (ไม่ใช่โหมดฝึก)

model_dim = model.visual.output_dim
if model_dim != EMBEDDING_DIM:
    raise ValueError(
        f"โมเดล {IMAGE_MODEL_NAME} ให้เวกเตอร์ขนาด {model_dim} "
        f"แต่ EMBEDDING_DIM ใน .env ตั้งไว้ {EMBEDDING_DIM}"
    )
print("โหลดโมเดลรูปเสร็จ")


def embed_image(image: Image.Image) -> list[float]:
    """แปลงรูป 1 รูปเป็นเวกเตอร์
        ตัวอย่าง:
        Image.open("BK-102.jpg") → [0.012, -0.034, ...] (ยาว 1024 ตัว)
    """

    # convert("RGB"): รูป PNG มีช่องโปร่งใส รูปขาวดำมีสีไม่ครบ → แปลงให้เป็น 3 สีเหมือนกันหมดก่อน
    # unsqueeze(0): โมเดลรับรูปเป็นชุด เลยห่อรูปเดียวให้เป็น "ชุดละ 1 รูป"
    pixels = preprocess(image.convert("RGB")).unsqueeze(0).to(DEVICE, dtype=DTYPE)

    # no_grad = ไม่ต้องจำค่าไว้ฝึกโมเดล ประหยัดหน่วยความจำ
    with torch.no_grad():
        vector = model.encode_image(pixels)
        # หารด้วยความยาว = ทำให้ยาว 1 (normalize) เหมือน normalize_embeddings=True ฝั่งข้อความ
        vector = vector / vector.norm(dim=-1, keepdim=True)


    # [0] = รูปแรก (รูปเดียว) / float() = กลับเป็น fp32 / cpu().tolist() = เป็น list ธรรมดา
    return vector[0].float().cpu().tolist()

# ทดลองรันไฟล์นี้โดยตรง: โหลดรูปสินค้าจริง 3 รูปมาเทียบกัน
if __name__ == "__main__":
    import io
    import urllib.request

    SWATCH_URL = "https://pub-5b88d0f34fc74ac1a7930de74ad0733b.r2.dev/seed/swatches/{code}.jpg"

    def load_swatch(code: str) -> Image.Image:
        # ต้องตั้ง User-Agent เอง: Cloudflare (R2) บล็อกชื่อเริ่มต้น "Python-urllib" ว่าเป็นบอท → 403
        request = urllib.request.Request(SWATCH_URL.format(code=code), headers={"User-Agent": "CurtainShop-AI/1.0"})
        with urllib.request.urlopen(request, timeout=15) as response:
            return Image.open(io.BytesIO(response.read()))

    plain_a = embed_image(load_swatch("BK-102"))   # ผ้ากันแสงสีพื้น
    plain_b = embed_image(load_swatch("BK-105"))   # ผ้ากันแสงสีพื้น อีกสี
    flower = embed_image(load_swatch("FL-601"))    # ลายดอกไม้

    print("ขนาดเวกเตอร์:", len(plain_a))
    # เวกเตอร์ยาว 1 แล้ว → dot product = ความคล้าย (ใกล้ 1 = คล้ายมาก)
    score_plain = sum(a * b for a, b in zip(plain_a, plain_b))
    score_flower = sum(a * b for a, b in zip(plain_a, flower))
    print(f"BK-102 vs BK-105 (สีพื้นทั้งคู่): {score_plain:.3f}")
    print(f"BK-102 vs FL-601 (ลายดอกไม้):    {score_flower:.3f}")
