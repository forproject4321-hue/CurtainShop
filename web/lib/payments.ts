import "server-only";
import type { Prisma } from "./generated/prisma/client";

// บันทึกว่าจ่ายแล้ว ใช้ทั้ง QR (webhook) และเงินสด (แอดมิน)
//   tx = อยู่ใน transaction พังตรงไหนย้อนกลับทั้งหมด
export async function markPaid(tx: Prisma.TransactionClient, paymentId: number) {
  // บล็อก 1: เปลี่ยน payment เป็น paid + บันทึกเวลา
const updated = await tx.payment.updateMany(
           {
            where:{payment_id : paymentId, status: {not: "paid"}},
            data : {
            status: "paid",
            paid_at: new Date()
            }
           }
)
if(updated.count === 0) return null; // เคยบันทึกแล้ว ไม่ทำซ้ำ (Stripe อาจแจ้งมา 2 รอบ)
// หาแถวที่เพิ่งจ่ายไป เอาใบแจ้งหนี้มาด้วย
const payment = await tx.payment.findUniqueOrThrow({
  where: { payment_id: paymentId },
  include: { invoice: true },
});

// บล็อก 2: ปิด QR อื่นที่ค้างของใบเดียวกัน
  // กันกรณีลูกค้าเปิด QR ไว้ แล้วไปชำระเงินสดแทน
  // เปลี่ยนแถวที่ยังรอจ่ายเป็น expired จะได้ไม่มีรายการค้าง (แค่ใน DB · ปิด QR จริงใช้ cancelIntent)
await tx.payment.updateMany({
  where: {
    invoice_id: payment.invoice_id,   // ใบแจ้งหนี้เดียวกัน
    payment_id: {not: paymentId},   // ไม่ใช่แถวที่เพิ่งจ่าย 
    status: "pending",                // ยังรอจ่าย
  },
  data: { status: "expired" },       
});

  // บล็อก 3: ถ้าเป็นมัดจำ → สร้างงาน
let job = null;
if (payment.invoice.type === "deposit") {
  job = await tx.job.upsert({
    where: { quotation_id: payment.invoice.quotation_id },
    create: { quotation_id:payment.invoice.quotation_id },
    update: { },
  });
}
return { payment, job };

}