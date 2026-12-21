// POST /api/admin/contracts/{contract_id}/reject   แอดมินตรวจแล้วลูกค้าเซ็นผิด → ให้ลูกค้าเซ็นส่งใหม่
//   หน้าที่เรียก: app/admin/contracts/[id]/RejectContractButton.tsx
//   body: { note: "ยังไม่ได้เซ็นหน้า 2" }
//   signed → pending + เก็บ review_note · ไฟล์เดิมเก็บไว้ ลูกค้าส่งไฟล์ใหม่มาทับเอง
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { contract as contractFlow, canTransition } from "@/lib/status-rules";
import { notifyContractRejected } from "@/lib/line";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id + ข้อความ → 404 / 400
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const note = String(body?.note ?? "").trim();
  if (note === "") return NextResponse.json({ error: "กรุณาบอกลูกค้าว่าต้องแก้อะไร" }, { status: 400 });

  try {
    // บล็อก 3: หาใบสัญญา + เช็กสถานะ → 404 / 409
    const contract = await prisma.contract.findUnique({ where: { contract_id: Number(id) } });
    if (!contract) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });
    if (!canTransition(contractFlow, contract.status, "pending")) {
      return NextResponse.json({ error: "ใบสัญญานี้ไม่ได้รอตรวจ" }, { status: 409 });
    }

    // บล็อก 4: กลับเป็นรอลูกค้าเซ็น + เก็บข้อความที่ให้แก้
    await prisma.contract.update({
      where: { contract_id: contract.contract_id },
      data: { status: "pending", review_note: note },
    });

    // ส่ง LINE แจ้งลูกค้าพร้อม note
    await notifyContractRejected(contract.contract_id, note);
    return NextResponse.json({ review_note: note });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
