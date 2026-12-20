// GET /api/liff/quotations/{quotation_id}   รายละเอียดใบเสนอราคาให้ลูกค้าตรวจสอบ (ขอบเขต 1.3.3.3)
//   หน้าที่เรียก: app/liff/documents/quotations/[id]/page.tsx (useLiffData)
//   ต้องตอบ: { quotation, items } ให้ตรงกับ type Quotation / Item ในหน้านั้น
//   เอกสาร FA ไม่ต้องส่งในนี้ ปุ่ม "ดูเอกสาร" ขอลิงก์เองจาก /api/liff/documents/quotations/{record_id}/link
import { NextResponse } from "next/server";
import { currentCustomer,unauthorized } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { linkWorks } from "@/lib/flowaccount";
type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  // บล็อก 1: ตรวจว่าเป็นลูกค้าคนไหน → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id จาก URL 
  const { id } = await params;
    if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });

  // ครอบบล็อก 3–5 ด้วย try: DB ล่ม 
  try {
    // บล็อก 3: หาใบเสนอราคาของลูกค้าคนนี้ → 404
    //   ใช้ customerQuotation(customer_id, quotationId) จาก lib/customer-data.ts (กรองเจ้าของให้แล้ว)
    const quotation = await customerQuotation(c.customer_id, Number(id));
    if (!quotation) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });

    // บล็อก 4: ดึงรายการสินค้า quotation_item + ชื่อ/หน่วยจาก product
    //   ไม่ต้องกรองเจ้าของซ้ำ เพราะบล็อก 3 เช็กแล้วว่าใบนี้เป็นของลูกค้าคนนี้
    const rows = await prisma.quotation_item.findMany({
      where: { quotation_id: Number(id) },
      orderBy: { quotation_item_id: "asc" },
      select: {
        quotation_item_id: true,
        width: true,
        height: true,
        quantity: true,
        unit_price: true, // ราคา ณ วันออกใบ (ไม่ใช่ product.base_price ที่ร้านอาจเปลี่ยนทีหลัง)
        product: {
          select: {
            name: true,
            price_unit: true,
          },
        },
      },
    });

    // แปลงให้แบน ตรงกับ type Item ในหน้า LIFF
    //   { ..., product: { name: "ผ้าม่าน A", price_unit: "หลา" } } → { ..., name: "ผ้าม่าน A", price_unit: "หลา" }
    //   Decimal (width / height / unit_price) ส่งเป็น JSON แล้วกลายเป็น string เช่น "2.5" ตรงกับ type ในหน้า
    const items = rows.map((row) => ({
      quotation_item_id: row.quotation_item_id,
      name: row.product.name,
      price_unit: row.product.price_unit,
      width: row.width,
      height: row.height,
      quantity: row.quantity,
      unit_price: row.unit_price,
    }));

    // ลิงก์เอกสาร FA เสีย = หน้า LIFF ปิดปุ่มยืนยัน · ยังไม่มีใบใน FA = ลูกค้าดูเอกสารไม่ได้ ถือว่าเสีย
    let linkOk = false;
    if (quotation.record_id) {
      linkOk = await linkWorks("quotations", Number(quotation.record_id));
    }

    // บล็อก 5: ตอบกลับ → 200
    return NextResponse.json({ quotation, items, link_ok: linkOk });
  } catch (e) {
    // error ไม่คาดคิด (DB ล่ม) → 500
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
