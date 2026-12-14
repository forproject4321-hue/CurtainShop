// POST /api/liff/catalog/search-image   ค้นหาสินค้าด้วยรูป (ส่งต่อไป ai-server)
//   รับ FormData { image: ไฟล์รูป }
//   ตอบ { results: [{ product_id: 7, score: 0.97 }, ...] } เรียงจากคล้ายที่สุดไปน้อยสุด
//   ai-server ปิด/ล่ม → 503

import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB ต้องตรงกับ MAX_IMAGE_BYTES ใน ai-server/app/routers/search.py
const SEARCH_LIMIT = Number(process.env.AI_SEARCH_LIMIT || 20);
const MIN_SCORE = Number(process.env.AI_IMAGE_MIN_SCORE || 0); // คนละเกณฑ์กับข้อความ (คะแนนรูปสูงกว่ามาก)
const TIMEOUT_MS = 20_000; // รูปใหญ่กว่าข้อความ ส่ง+อ่านนานกว่า เลยรอนานกว่าข้อความ

// หน้าตาผลที่ ai-server ส่งมา
type AiResult = {
  product_id: number; // รหัสสินค้า
  name: string;       // ชื่อสินค้า (ไม่ส่งต่อ)
  score: number;      // ความคล้าย 0–1
};

export async function POST(req: Request) {
    const customer = await currentCustomer(req);
    if (!customer) return unauthorized();

//ตรวจไฟล์ ไม่เชื่อหน้าเว็บ ต้องตรวจซ้ำ
    const form = await req.formData().catch(() => null);
    const image = form?.get("image");

    if (!(image instanceof File) || !image.type.startsWith("image/")) {
        return NextResponse.json({ error: "กรุณาเลือกไฟล์รูป" }, { status: 400 });
    }

    if (image.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: "รูปใหญ่เกิน 10 MB" }, { status: 413 });
    }

//ส่งรูปต่อให้ ai-server
//ไม่ใส่ Content-Type เอง: fetch จะใส่ "multipart/form-data; boundary=..." ให้ถูกต้องเอง
    const aiForm = new FormData();
    aiForm.append("image", image);
    aiForm.append("limit", String(SEARCH_LIMIT));

    let aiResults: AiResult[];
    try {
        const res = await fetch(`${process.env.AI_SERVER_URL}/search/image`, {
            method: "POST",
            headers: { "X-API-Key": process.env.AI_SERVER_API_KEY ?? "" },
            body: aiForm,
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        // 400 = ai-server เปิดแล้วไม่ใช่รูป (เช่น ไฟล์เสีย) → บอกลูกค้าให้เลือกรูปใหม่
        if (res.status === 400) {
            return NextResponse.json({ error: "เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น" }, { status: 400 });
        }
        if (!res.ok) throw new Error(`ai-server ตอบ ${res.status}`);
        const data = await res.json();
        aiResults = data.results;
    } catch (error) {
        console.error("ค้นหาด้วยรูปไม่สำเร็จ:", error);
        return NextResponse.json({ error: "ค้นหาด้วยรูปไม่ได้ชั่วคราว" }, { status: 503 });
    }

    //ตัดผลคะแนนต่ำ ส่งกลับแค่ id + score
    const goodResults = aiResults.filter((item) => item.score >= MIN_SCORE);
    const results = goodResults.map((item) => ({ product_id: item.product_id, score: item.score }));
    return NextResponse.json({ results });
}


