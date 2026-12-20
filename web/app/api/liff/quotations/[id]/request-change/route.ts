// POST /api/liff/quotations/{quotation_id}/request-change   ลูกค้าแจ้งว่าข้อมูลใบเสนอราคาไม่ถูกต้อง (Activity Diagram 3-4)
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { quotation as quotationFlow, canTransition } from "@/lib/status-rules";

type Params = { params: Promise<{ id: string }> };

const MAX_NOTE = 500; // กันคนยิง API ตรงส่งข้อความยาวมากเข้า DB

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ตรวจว่าเป็นลูกค้าคนไหน → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id จาก URL + note จาก body → 404 / 400
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
  }
  const quotationId = Number(id);

  // note
  const body = await req.json().catch(() => null);
  const note = String(body?.note ?? "").trim();
  if (note === "") {
    return NextResponse.json({ error: "กรุณาระบุสิ่งที่ต้องแก้ไข" }, { status: 400 });
  }
  if (note.length > MAX_NOTE) {
    return NextResponse.json({ error: `ข้อความยาวไม่เกิน ${MAX_NOTE} ตัวอักษร` }, { status: 400 });
  }

  try {
    // บล็อก 3: หาใบของลูกค้าคนนี้ → 404 / ยืนยันแล้วหรือออกใบแจ้งหนี้แล้ว = แจ้งแก้ไม่ได้ → 409
    const quotation = await customerQuotation(c.customer_id, quotationId);
    if (!quotation) {
      return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    }
    if (!canTransition(quotationFlow, quotation.status, "changes_requested")) {
      return NextResponse.json({ error: "ใบเสนอราคานี้แจ้งแก้ไขไม่ได้" }, { status: 409 });
    }

    // บล็อก 4: เปลี่ยนสถานะเป็นรอแก้ไข + เก็บข้อความ → 200
    await prisma.quotation.update({
      where: { quotation_id: quotationId },
      data: {
        status: "changes_requested",
        change_request_note: note,
      },
    });

    // TODO: แจ้งเตือนแอดมิน (Use Case 22)
    return NextResponse.json({ change_request_note: note });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 }); // DB ล่ม
  }
}
