// POST /api/liff/payments   ลูกค้าขอ QR พร้อมเพย์ · body: { invoice_id }
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerInvoice } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { cancelIntent, createPromptPay,expiresAt } from "@/lib/stripe";


export async function POST(req: Request) {
  // บล็อก 1: login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน invoice_id → 400
  const body = await req.json().catch(() => null);
  if (!/^\d+$/.test(body?.invoice_id)) {
    return NextResponse.json({ error: "ไม่พบใบแจ้งหนี้" }, { status: 400 });
  }

  try {
    // บล็อก 3: หาใบแจ้งหนี้ → 404 / เช็กว่าจ่ายได้ไหม → 409 / มีอีเมลไหม → 400
    const invoice = await customerInvoice(c.customer_id, Number(body.invoice_id));
    if(invoice === null){
        return NextResponse.json({error: "ไม่พบใบแจ้งหนี้" },{status: 404})
    }
    if (invoice.is_paid) {
    return NextResponse.json({ error: "ใบนี้ชำระแล้ว" }, { status: 409 });
    }
    if (invoice.status !== "issued") {
    return NextResponse.json({ error: "ใบนี้ยังชำระไม่ได้" }, { status: 409 });
    }
    if(c.email === null){
       return NextResponse.json({ error: "กรุณากรอกอีเมลก่อนชำระด้วย QR" }, { status: 400 });
    }

    // บล็อก 4: ปิด QR เดิมที่ค้าง (ปิดที่ Stripe ก่อน แล้วค่อยแก้ DB)
    const oldPayments = await prisma.payment.findMany({
    where: { invoice_id: invoice.invoice_id, status: "pending", pay_method: "qr_code" },
    });
    for (const oldPayment of oldPayments) {
    if (oldPayment.qr_ref) {
        const cancelled = await cancelIntent(oldPayment.qr_ref);
        if (!cancelled) {
        return NextResponse.json({ error: "กำลังตรวจสอบการชำระเงินเดิม กรุณารอสักครู่" }, { status: 409 });
        }
    }
    await prisma.payment.updateMany({
        where: { payment_id: oldPayment.payment_id, status: "pending" },
        data: { status: "expired" },
    });
    }
    
    // บล็อก 5: สร้าง QR ใหม่ที่ Stripe → 502
    let intent;
    try {
    intent = await createPromptPay(invoice.amount, { invoice_id: String(invoice.invoice_id) }, c.email);
    } catch {
    return NextResponse.json({ error: "สร้าง QR ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
    }
    // บล็อก 6: บันทึก payment → 201
    const payment = await prisma.payment.create({
    data: {
        invoice_id: invoice.invoice_id,
        amount: invoice.amount,
        qr_ref: intent.id,
        pay_method: "qr_code",
    },
    });
    return NextResponse.json({
    payment_id: payment.payment_id,
    amount: invoice.amount,
    qr_image: intent.qr_image,
    expires_at: expiresAt(intent),
    }, { status: 201 });


  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}