// POST /api/admin/invoices/{invoice_id}/cash   แอดมินรับเงินสดหน้าร้าน
//   หน้าที่เรียก: app/admin/invoices/ReceiveCashButton.tsx
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { cancelIntent } from "@/lib/stripe";
import { markPaid } from "@/lib/payments";
import { notifyJobStatus, notifyPaymentReceived } from "@/lib/line";
type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id → 404
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบแจ้งหนี้" }, { status: 404 });

  // บล็อก 3: หาใบแจ้งหนี้ → 404 / เช็กว่ารับเงินได้ไหม → 409
  const invoice = await prisma.invoice.findUnique({
    where: { invoice_id: Number(id) },
    include: { payment: true },
  });
  if (!invoice) return NextResponse.json({ error: "ไม่พบใบแจ้งหนี้" }, { status: 404 });

  const isPaid = invoice.payment.some((payment) => payment.status === "paid");
  if (isPaid) return NextResponse.json({ error: "ใบนี้ชำระแล้ว" }, { status: 409 });

  if (invoice.status !== "issued") {
    return NextResponse.json({ error: "ใบนี้ยังรับเงินไม่ได้" }, { status: 409 });
  }

  // บล็อก 4: ปิด QR ที่ค้างที่ Stripe ก่อน กันลูกค้าจ่ายซ้ำ
  //   ปิดไม่ได้ = ลูกค้าอาจเพิ่งจ่ายผ่าน QR → ห้ามรับเงินสด
  for (const payment of invoice.payment) {
    if (payment.status === "pending" && payment.qr_ref) {
      const cancelled = await cancelIntent(payment.qr_ref);
      if (!cancelled) {
        return NextResponse.json({ error: "ลูกค้าอาจเพิ่งจ่ายผ่าน QR กรุณารอสักครู่แล้วลองใหม่" }, { status: 409 });
      }
    }
  }

  try {
    // บล็อก 5: บันทึกเงินสด + เปลี่ยนเป็นจ่ายแล้ว + สร้างงาน (พังตรงไหนย้อนกลับทั้งหมด)
    const result = await prisma.$transaction(async (tx) => {
      // ล็อกใบนี้ไว้ คนที่กดทีหลังต้องรอจนคนแรกบันทึกเสร็จ
      await tx.$queryRaw`SELECT invoice_id FROM invoice WHERE invoice_id = ${invoice.invoice_id} FOR UPDATE`;

      // เช็กใหม่หลังได้ล็อก เพราะระหว่างรอ อีกคนอาจรับเงินไปแล้ว
      const paidPayment = await tx.payment.findFirst({
        where: { invoice_id: invoice.invoice_id, status: "paid" },
      });
      if (paidPayment) return null;

      const payment = await tx.payment.create({
        data: {
          invoice_id: invoice.invoice_id,
          admin_id: session.admin_id, // ใครรับเงิน
          amount: invoice.amount,     // ยอดเต็มจาก DB ไม่รับจากหน้าเว็บ
          pay_method: "cash",
        },
      });
      return await markPaid(tx, payment.payment_id); // ได้ { payment, job }
    });
    if (result === null) {
      return NextResponse.json({ error: "ใบนี้ชำระแล้ว" }, { status: 409 });
    }

    // บล็อก 6: แจ้งลูกค้าทาง LINE (หลังบันทึกสำเร็จแล้วเท่านั้น)
    await notifyPaymentReceived(result.payment.payment_id);
    if (result.job !== null) await notifyJobStatus(result.job.job_id); // มัดจำ = มีงานใหม่ "รอดำเนินการ"
    return NextResponse.json({ payment_id: result.payment.payment_id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
