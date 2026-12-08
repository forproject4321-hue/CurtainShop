// PATCH /api/admin/estimates/{id}/contacted   เปลี่ยนสถานะการติดต่อลูกค้าของใบประเมินราคา (Use Case 12)
// body: { is_contacted: true | false }
//   ไม่ได้ login = 401 · id หรือ body ผิด = 400 · ไม่พบใบประเมิน = 404 · สำเร็จ = 200 { estimate }
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { setContacted } from "@/lib/estimates";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  // บล็อก 2: ตรวจ id และ body (ไม่เชื่อข้อมูลจากหน้าเว็บ)
  //   "12" → 12 ✓ · "0", "-1", "abc", "1.5" → ไม่รับ
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: "รหัสใบประเมินไม่ถูกต้อง" }, { status: 400 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.is_contacted !== "boolean") {
    return NextResponse.json({ error: "ต้องระบุสถานะการติดต่อ" }, { status: 400 });
  }

  // บล็อก 3: บันทึก
  const estimate = await setContacted(id, body.is_contacted);
  if (!estimate) {
    return NextResponse.json({ error: "ไม่พบใบประเมินราคา" }, { status: 404 });
  }
  return NextResponse.json({ estimate });
}
