// GET /api/liff/payments/{payment_id}   หน้า QR ถามสถานะทุก 3 วินาที
//   ไฟล์นี้ไม่บันทึก paid (webhook เป็นคนบันทึก) แค่อ่านให้ดู + ปิด QR ที่เกินเวลา
import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { customerPayment } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { cancelIntent, expiresAt, getIntent } from "@/lib/stripe";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  // บล็อก 1: login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id จาก URL → 404
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบรายการชำระเงิน" }, { status: 404 });

  try {
    // บล็อก 3: หา payment ของลูกค้าคนนี้ → 404
    const payment = await customerPayment(c.customer_id, Number(id));
    if (!payment) return NextResponse.json({ error: "ไม่พบรายการชำระเงิน" }, { status: 404 });

    // TODO: ตอนทำปุ่มแก้ไข/ยกเลิกใบแจ้งหนี้ ส่ง invoice_status กลับไปด้วย หน้าจอจะได้ปิด QR ที่เปิดค้างอยู่
    // บล็อก 4: ไม่ได้รอจ่ายแล้ว (paid / expired) → ตอบสถานะเลย ไม่ต้องถาม Stripe
    if (payment.status !== "pending" || !payment.qr_ref) {
      return NextResponse.json({ payment_id: payment.payment_id, amount: payment.amount, status: payment.status });
    }

    // บล็อก 5: ยังรอจ่าย → เช็กว่าเกินเวลาไหม
    const intent = await getIntent(payment.qr_ref);
    if (new Date() > expiresAt(intent)) {
      // ปิดที่ Stripe ให้สำเร็จก่อน แล้วค่อยแก้ DB ไม่งั้นรูป QR ที่แคปไว้ยังจ่ายได้
      const cancelled = await cancelIntent(payment.qr_ref);
      if (cancelled) {
        await prisma.payment.updateMany({
          where: { payment_id: payment.payment_id, status: "pending" },
          data: { status: "expired" },
        });
        return NextResponse.json({ payment_id: payment.payment_id, amount: payment.amount, status: "expired" });
      }
      // ยกเลิกไม่ได้ = ลูกค้าอาจเพิ่งจ่าย คง pending ไว้ รอ webhook
    }

    // บล็อก 6: ยังรอจ่ายอยู่ → ส่งรูป QR กลับไปด้วย (เผื่อลูกค้าปิดหน้าแล้วเปิดใหม่)
    return NextResponse.json({
      payment_id: payment.payment_id,
      amount: payment.amount,
      status: "pending",
      qr_image: intent.qr_image,
      expires_at: expiresAt(intent),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
