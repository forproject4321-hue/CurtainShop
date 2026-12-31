// POST /api/stripe/webhook   Stripe แจ้งผลการชำระ (ตรวจลายเซ็นแทนการ login)
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { markPaid } from "@/lib/payments";
import { notifyJobStatus, notifyPaymentReceived } from "@/lib/line";
import { verifyWebhook } from "@/lib/stripe";

export async function POST(req: Request) {
  // บล็อก 1: ตรวจลายเซ็นว่ามาจาก Stripe จริง → 400
  const raw = await req.text(); // ต้องใช้ข้อความดิบ ใช้ req.json() แล้วลายเซ็นจะไม่ตรง
  if (!verifyWebhook(raw, req.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "ลายเซ็นไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    // บล็อก 2: หาว่าเป็น payment แถวไหน จากรหัส Stripe
    const event = JSON.parse(raw);
    const intentId = event.data.object.id; // เช่น "pi_AAA"
    const payment = await prisma.payment.findFirst({ where: { qr_ref: intentId } });
    if (!payment) return NextResponse.json({ received: true }); // ไม่ใช่ของระบบเรา

    // บล็อก 3: ทำตามเรื่องที่แจ้งมา
    if (event.type === "payment_intent.succeeded") {
      const result = await prisma.$transaction(async (tx) => {
        return await markPaid(tx, payment.payment_id);
      });
      // ส่ง LINE หลังบันทึกสำเร็จ null = เคยบันทึกแล้ว (Stripe แจ้งซ้ำ) ไม่ส่งซ้ำ
      if (result !== null) {
        await notifyPaymentReceived(payment.payment_id);
        if (result.job !== null) await notifyJobStatus(result.job.job_id); // มัดจำ = มีงานใหม่ "รอดำเนินการ"
      }

    } else if (event.type === "payment_intent.payment_failed" || event.type === "payment_intent.canceled") {
      await prisma.payment.updateMany({
        where: { payment_id: payment.payment_id, status: "pending" },
        data: { status: "expired"},
      });
    }

    // บล็อก 4: ตอบ Stripe ว่าได้รับแล้ว → 200
    return NextResponse.json({ received: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 }); // Stripe จะส่งมาใหม่เอง
  }
}
