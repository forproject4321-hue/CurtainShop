// POST /api/liff/catalog/search   ค้นหาสินค้าด้วย AI (ส่งต่อไป ai-server)
//   รับ { text: "ผ้าม่านทึบแสงห้องนอน" }
//   ตอบ { results: [{ product_id: 10, score: 0.66 }, ...] } เรียงจากตรงที่สุดไปน้อยสุด
//   ai-server ปิด/ล่ม → 503 หน้าเว็บกลับไปใช้ค้นหาแบบเดิม
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";

// บล็อก 1: ค่าคงที่
const MAX_TEXT_LENGTH = 200; // ต้องตรงกับ MAX_TEXT_LENGTH ใน ai-server/app/routers/embed.py
const SEARCH_LIMIT = Number(process.env.AI_SEARCH_LIMIT || 20);
const MIN_SCORE = Number(process.env.AI_SEARCH_MIN_SCORE || 0); // ผลที่คะแนนต่ำกว่านี้ไม่ส่งกลับ
const TIMEOUT_MS = 10_000; // ai-server ตอบช้าเกิน 10 วิ = ถือว่าใช้ไม่ได้

// หน้าตาผลที่ ai-server ส่งมา
type AiResult = {
  product_id: number; // รหัสสินค้า
  name: string;       // ชื่อสินค้า (ไม่ส่งต่อ หน้าเว็บมีชื่ออยู่แล้ว)
  score: number;      // ความคล้าย 0–1
};

export async function POST(req: Request) {
  const customer = await currentCustomer(req);
  if (!customer) return unauthorized();

  // บล็อก 2: ตรวจข้อความ (ตรวจซ้ำที่นี่ ไม่เชื่อหน้าเว็บ)
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length === 0 || text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json({ error: `พิมพ์คำค้นหา 1–${MAX_TEXT_LENGTH} ตัวอักษร` }, { status: 400 });
  }

  // บล็อก 3: เรียก ai-server
  let aiResults: AiResult[];
  try {
    const res = await fetch(`${process.env.AI_SERVER_URL}/search/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": process.env.AI_SERVER_API_KEY ?? "" },
      body: JSON.stringify({ text, limit: SEARCH_LIMIT }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`ai-server ตอบ ${res.status}`);
    const data = await res.json();
    aiResults = data.results;
  } catch (error) {
    console.error("ค้นหาด้วย AI ไม่สำเร็จ:", error);
    return NextResponse.json({ error: "ค้นหาด้วย AI ไม่ได้ชั่วคราว" }, { status: 503 });
  }

  // บล็อก 4: ตัดผลคะแนนต่ำทิ้ง แล้วส่งกลับแค่ id + score (ราคา/รูป หน้าเว็บใช้ของเดิมจาก /api/liff/catalog)
  const goodResults = aiResults.filter((item) => item.score >= MIN_SCORE);
  const results = goodResults.map((item) => ({ product_id: item.product_id, score: item.score }));
  return NextResponse.json({ results });
}