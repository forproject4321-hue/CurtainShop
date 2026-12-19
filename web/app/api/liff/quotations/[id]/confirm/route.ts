// POST /api/liff/quotations/{quotation_id}/confirm   ลูกค้ายืนยันใบเสนอราคา (Activity Diagram 3-4)
//   หน้าที่เรียก: ปุ่ม "ยืนยันใบเสนอราคา" ใน app/liff/documents/quotations/[id]/page.tsx (confirm())
//   ยังไม่แน่ว่าต้องมีไหม: ถ้าใช้ flow ใหม่ (ออกใบแจ้งหนี้ทันที จ่ายมัดจำ = ยืนยัน) ไม่ต้องทำไฟล์นี้
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { flowAccount } from "@/lib/flowaccount";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ตรวจว่าเป็นลูกค้าคนไหน → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id จาก URL → 404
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
    if (quotation.confirmed_at !== null) {
      return NextResponse.json({ error: "ยืนยันใบเสนอราคานี้แล้ว" }, { status: 409 });
    }
    // แจ้งแก้ไว้แล้ว = ร้านกำลังจะแก้ใบ ยืนยันใบเดิมไม่ได้ ต้องรอใบที่แก้แล้ว
    if (quotation.change_request) { //todo add field change_request + status quotation แทนดูจากเวลา
      return NextResponse.json({ error: "แจ้งแก้ไขไว้แล้ว รอร้านส่งใบเสนอราคาฉบับแก้ไข" }, { status: 409 });
    }
    // TODO: ห้ามยืนยัน ถ้าเข้าข้อใดข้อหนึ่ง → 409
    //   1. ลิงก์เอกสาร FA เสีย: ขอลิงก์จาก FA แล้วดูสถานะ ถ้าไม่ใช่ 200 = เสีย
    //   2. ใบสัญญาที่แอดมินยังไม่ได้ตรวจว่าถูก (ต้องมีช่องเก็บว่าแอดมินตรวจแล้วก่อน)

    // บล็อก 4: เปลี่ยนสถานะใน FA เป็น "อนุมัติ" → 502 ถ้า FA ไม่รับ
    //   ทำก่อนบันทึกฝั่งเรา: FA ไม่รับ = ไม่บันทึกอะไรเลย สองระบบจะได้ตรงกัน
    //   ข้ามเมื่อ ไม่มี record_id (ใบยังไม่ได้สร้างใน FA) หรือมีใบแจ้งหนี้แล้ว (FA ล็อกใบ เปลี่ยนสถานะไม่ได้)
    if (quotation.record_id && !quotation.has_invoice) {
      const fa = await flowAccount("POST", `/quotations/${quotation.record_id}/status/approved`);
      // FA บอกผลจริงใน data.status ด้วย ได้ 200 อย่างเดียวยังไม่พอ
      if (fa.status !== 200 || !fa.data?.status) {
        return NextResponse.json({ error: "ยืนยันไม่ได้ในขณะนี้ ระบบเอกสารของร้านขัดข้อง กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
      }
    }

    // บล็อก 5: บันทึกเวลาที่ยืนยัน → 200
    //   where confirmed_at: null = กันกดซ้ำพร้อมกัน 2 ครั้ง ครั้งที่ 2 จะไม่ทับเวลาเดิม
    const confirmedAt = new Date();
    await prisma.quotation.updateMany({
      where: { quotation_id: quotationId, confirmed_at: null },
      data: { confirmed_at: confirmedAt },
    });

    // TODO: แจ้งเตือนแอดมิน (Use Case 22)
    return NextResponse.json({ confirmed_at: confirmedAt });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 }); // DB ล่ม / FA ไม่ตอบ
  }
}
