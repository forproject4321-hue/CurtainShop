// GET /api/admin/staff   ดูรายชื่อบัญชีในตาราง admin (role admin เท่านั้น)
//   ตอนนี้เป็นโค้ดเปลือย ไว้เทสว่าใครเรียกได้ (ดู console.log ใน terminal ที่รัน npm run dev)
//   หน้าที่จะเรียก: app/admin/staff/page.tsx (ยังไม่ได้ต่อ)
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  // บล็อก 1: ต้อง login → 401 · ต้องเป็น admin → 403 (role สดจากตาราง ดู getSession)
  const session = await getSession();
  if (!session) {
    console.log("[GET /api/admin/staff] 401 ไม่ได้ login");
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }
  if (session.role !== "admin") {
    console.log("[GET /api/admin/staff] 403 admin_id", session.admin_id, "role", session.role);
    return NextResponse.json({ error: "ไม่มีสิทธิ์" }, { status: 403 });
  }

  // บล็อก 2: ดึงรายชื่อบัญชี
  const admins = await prisma.admin.findMany({
    select: { admin_id: true, username: true, full_name: true, role: true },
    orderBy: { admin_id: "asc" },
  });
  console.log("[GET /api/admin/staff] 200 admin_id", session.admin_id, "ได้", admins.length, "บัญชี");
  return NextResponse.json(admins);
}
