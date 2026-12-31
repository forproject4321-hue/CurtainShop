// GET /api/liff/invoices/{invoice_id}   ใบแจ้งหนี้ 1 ใบ ให้หน้าชำระเงินแสดงยอด
//   หน้าที่เรียก: app/liff/payments/[id]/page.tsx
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerInvoice } from "@/lib/customer-data";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  // บล็อก 1: login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id จาก URL → 404
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบแจ้งหนี้" }, { status: 404 });

  try {
    // บล็อก 3: หาใบแจ้งหนี้ของลูกค้าคนนี้ → 404
    const invoice = await customerInvoice(c.customer_id, Number(id));
    if (!invoice) return NextResponse.json({ error: "ไม่พบใบแจ้งหนี้" }, { status: 404 });

    return NextResponse.json({ invoice });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
