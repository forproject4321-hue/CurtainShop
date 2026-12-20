// POST /api/liff/quotations/{quotation_id}/confirm   ลูกค้ายืนยันใบเสนอราคา (Activity Diagram 3-4)
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { flowAccount } from "@/lib/flowaccount";
import { prisma } from "@/lib/prisma";
import { quotation as quotationFlow, canTransition } from "@/lib/status-rules";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: id จาก URL → 404
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
  }
  const quotationId = Number(id);

  try {
    // บล็อก 3: หาใบ → 404 / เช็กสถานะ → 409
    const quotation = await customerQuotation(c.customer_id, quotationId);
    if (!quotation) {
      return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    }
    if (!canTransition(quotationFlow, quotation.status, "accepted")) {
      return NextResponse.json({ error: "ใบเสนอราคานี้ยืนยันไม่ได้" }, { status: 409 });
    }

    // บล็อก 4: อนุมัติใน FA ก่อน (FA ไม่รับ = ไม่บันทึกฝั่งเรา) → 502
    //   ข้ามถ้ายังไม่มีใบใน FA หรือมีใบแจ้งหนี้แล้ว (FA ล็อกใบ)
    if (quotation.record_id && !quotation.has_invoice) {
      const fa = await flowAccount("POST", `/quotations/${quotation.record_id}/status/approved`);
      if (fa.status !== 200 || !fa.data?.status) {
        return NextResponse.json({ error: "ยืนยันไม่ได้ในขณะนี้ ระบบเอกสารของร้านขัดข้อง กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
      }
    }

    // บล็อก 5: บันทึก → 200
    //   confirmed_at: null = กันกดซ้ำ · dashboard นับยอดขายจาก confirmed_at
    const confirmedAt = new Date();
    await prisma.quotation.updateMany({
      where: { quotation_id: quotationId, confirmed_at: null },
      data: { status: "accepted", confirmed_at: confirmedAt },
    });

    // TODO: แจ้งเตือนแอดมิน (Use Case 22)
    return NextResponse.json({ confirmed_at: confirmedAt });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
