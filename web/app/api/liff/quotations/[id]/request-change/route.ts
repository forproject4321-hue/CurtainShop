// POST /api/liff/quotations/{quotation_id}/request-change   ลูกค้าแจ้งว่าข้อมูลใบเสนอราคาไม่ถูกต้อง (Activity Diagram 3-4)
//   หน้าที่เรียก: ปุ่ม "ส่งให้ร้าน" ใน app/liff/documents/quotations/[id]/page.tsx (requestChange())
//   body: { note } เช่น "ห้องนอนกว้าง 2.2 เมตร ไม่ใช่ 2 เมตร"
//   บันทึกแล้ว แอดมินจึงเข้าหน้าแก้ไขใบเสนอราคาได้ (edit/page.tsx เช็ก details.change_request)
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";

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

  // { "note": "  ห้องนอนกว้าง 2.2 ม.  " } → "ห้องนอนกว้าง 2.2 ม." / ไม่ส่งมา → ""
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
    if (quotation.confirmed_at !== null) {
      return NextResponse.json({ error: "ยืนยันใบเสนอราคานี้แล้ว" }, { status: 409 });
    }
    if (quotation.has_invoice) {
      return NextResponse.json({ error: "ร้านออกใบแจ้งหนี้แล้ว กรุณาติดต่อร้านทางแชท" }, { status: 409 });
    }

    // บล็อก 4: เติม change_request ลง details → 200
    //   อ่าน details เดิมมาก่อน แล้วก๊อปทุกช่องใส่ก้อนใหม่ ค่อยเติมข้อความแจ้งแก้ลงไป
    //   ถ้าไม่ก๊อปของเดิม ชื่อ/ที่อยู่ลูกค้าบนเอกสารจะหายหมด
    //   ถ้าลูกค้าเคยแจ้งแก้มาก่อน ข้อความใหม่จะแทนข้อความเก่า
    const current = await prisma.quotation.findUnique({ where: { quotation_id: quotationId }, select: { details: true } });
    const changeRequest = { note: note, requested_at: new Date().toISOString() };
    await prisma.quotation.update({
      where: { quotation_id: quotationId },
      data: { details: { ...(current?.details as object), change_request: changeRequest } },
    });

    // TODO: แจ้งเตือนแอดมิน (Use Case 22)
    return NextResponse.json({ change_request: changeRequest });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 }); // DB ล่ม
  }
}
