// ระบุตัวลูกค้าจาก LINE ID token (Use Case 1) ใช้ฝั่งเซิร์ฟเวอร์เท่านั้น
// หน้า LIFF ส่ง ID token มาใน header Authorization: Bearer <token>
// เซิร์ฟเวอร์ตรวจ token กับ LINE แล้วใช้ sub (LINE User ID) หาลูกค้า ห้ามเชื่อ customer_id ที่หน้าเว็บส่งมา
// LIFF_MOCK=true (ยังไม่มี LIFF ID) = ใช้ลูกค้าทดสอบ LIFF_MOCK_LINE_USER_ID หรือลูกค้าคนแรก
import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { customer as CustomerRow } from "@/lib/generated/prisma/client";


export type Customer = {
  customer_id: number; line_user_id: string; display_name: string;
  full_name: string | null; phone: string | null; address: string | null;
  email: string | null; // คอลัมน์ customer.email (varchar 100) · ยังไม่กรอก = null
  details: Record<string, string>;
};

// แถวจาก Prisma → Customer
// details เป็นคอลัมน์ jsonb Prisma เลยให้ type กว้างๆ (JsonValue = อะไรก็ได้)
// แต่ในตารางเราเก็บเป็น { ชื่อช่อง: ข้อความ } เสมอ (ค่าเริ่มต้น "{}" · เขียนโดย lib/buyer.ts)
// เช่น { zip_code: "10110" } → details.zip_code = "10110"
function toCustomer(row: CustomerRow): Customer {
  return { ...row, details: row.details as Record<string, string> };
}

async function verifyIdToken(idToken: string) {
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: process.env.LINE_LOGIN_CHANNEL_ID ?? "" }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.sub ? { lineUserId: data.sub as string, name: (data.name as string) ?? "ลูกค้า LINE" } : null;
}

// คืนข้อมูลลูกค้า หรือ null ถ้ายืนยันตัวตนไม่ได้; ลูกค้าใหม่ = สร้างให้อัตโนมัติ
export async function currentCustomer(req: Request): Promise<Customer | null> {
  // เฉพาะ npm run dev: ตั้ง LIFF_MOCK บน Vercel (production) ก็ไม่มีผล กันทุกคนกลายเป็นลูกค้าคนแรก
  if (process.env.LIFF_MOCK === "true" && process.env.NODE_ENV === "development") {
    const r = process.env.LIFF_MOCK_LINE_USER_ID
      ? await prisma.customer.findUnique({
        where: { line_user_id: process.env.LIFF_MOCK_LINE_USER_ID },
      })
      : await prisma.customer.findFirst({ orderBy: { customer_id: "asc" } });
    if (!r) return null; // ไม่มีลูกค้าทดสอบในตาราง
    return toCustomer(r);
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const line = await verifyIdToken(token);
  if (!line) return null;

  const r = await prisma.customer.upsert({
    where: {line_user_id: line.lineUserId},
    create: {
      line_user_id: line.lineUserId,
      display_name: line.name,

    },
    update: { display_name: line.name },
  })
  return toCustomer(r);
}

export const unauthorized = () => NextResponse.json({ error: "ไม่สามารถเข้าสู่ระบบได้" }, { status: 401 });