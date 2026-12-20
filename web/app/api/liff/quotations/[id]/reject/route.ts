// POST /api/liff/quotations/{quotation_id}/reject   ลูกค้าไม่อนุมัติใบเสนอราคา (pending → rejected)
//   หน้าที่เรียก: app/liff/documents/quotations/[id]/page.tsx · rejected = จบ เปลี่ยนกลับไม่ได้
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
    // บล็อก 3: หาใบของลูกค้าคนนี้ → 404 / เช็กสถานะ → 409
    const quotation = await customerQuotation(c.customer_id, quotationId);
    if (!quotation) {
      return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    }
    if (!canTransition(quotationFlow, quotation.status, "rejected")) {
      return NextResponse.json({ error: "ใบเสนอราคานี้ไม่อนุมัติไม่ได้" }, { status: 409 });
    }

    // บล็อก 4: ไม่อนุมัติใน FA ก่อน (FA ไม่รับ = ไม่บันทึกฝั่งเรา) → 502 · ท่าเดียวกับ confirm
    //   FA statusId "rejected" = เมนู "ไม่อนุมัติ" ในหน้า FA (เอกสาร API เขียนว่า "ยกเลิก")
    //   ข้ามถ้ายังไม่มีใบใน FA หรือมีใบแจ้งหนี้แล้ว (FA ล็อกใบ)
    if (quotation.record_id && !quotation.has_invoice) {
      const fa = await flowAccount("POST", `/quotations/${quotation.record_id}/status/rejected`);
      if (fa.status !== 200 || !fa.data?.status) {
        return NextResponse.json({ error: "ทำรายการไม่ได้ในขณะนี้ ระบบเอกสารของร้านขัดข้อง กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
      }
    }

    // บล็อก 5: บันทึก → 200
    //   status: "pending" ใน where = กันกดซ้ำ / กันชนกับกดอนุมัติพร้อมกัน
    await prisma.quotation.updateMany({
      where: { quotation_id: quotationId, status: "pending" },
      data: { status: "rejected" },
    });

    // TODO: แจ้งเตือนแอดมิน (Use Case 22)
    return NextResponse.json({ status: "rejected" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
