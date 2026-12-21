// POST /api/admin/contracts/{contract_id}/confirm   แอดมินตรวจแล้วผ่าน → ยืนยันใบสัญญา
//   หน้าที่เรียก: app/admin/contracts/[id]/ConfirmContractButton.tsx
//   signed → accepted · ส่ง LINE แจ้งลูกค้า
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { contract as contractFlow, canTransition } from "@/lib/status-rules";
import { notifyContractConfirmed } from "@/lib/line";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id  → 404 
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });

  try {
    // บล็อก 3: หาใบสัญญา + เช็กสถานะ → 404 / 409
    const contract = await prisma.contract.findUnique({ where: { contract_id: Number(id) } });
    if (!contract) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });
    if (!canTransition(contractFlow, contract.status, "accepted")) {
      return NextResponse.json({ error: "ใบสัญญานี้ไม่ได้รอตรวจ" }, { status: 409 });
    }

    // บล็อก 4: เปลี่ยนสถานะ
    await prisma.contract.update({
      where: { contract_id: contract.contract_id },
      data: { status: "accepted", review_note: null },
    });

    // ส่ง LINE แจ้งลูกค้าคอนเฟิร์ม
    await notifyContractConfirmed(contract.contract_id);
    return NextResponse.json({ status: "accepted" });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}