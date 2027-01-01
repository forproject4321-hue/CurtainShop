import "server-only";
import {prisma} from '@/lib/prisma'
import { JOB_STATUS } from "@/components/admin/ui";


//   to       = LINE User ID ของลูกค้า (customer.line_user_id)
//   messages = ข้อความ 
export async function sendLineMessage(to: string, messages: object[]) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`, 
    },
    body: JSON.stringify({ to, messages }),
  });
  // ไม่สำเร็จ LINE ตอบ JSON บอกสาเหตุ เช่น token ผิด / ลูกค้ายังไม่แอดเพื่อน 
  if (!res.ok) throw new Error(`LINE push ${res.status}: ${await res.text()}`);
}

// ลิงก์เปิดหน้าใน LIFF: https://liff.line.me/{LIFF ID}/{path} ต่อ path ท้าย Endpoint URL (/liff) [F]
function liffUrl(path: string) {
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
  return liffId ? `https://liff.line.me/${liffId}/${path}` : null;
}

const baht = (n: number) => Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2 });

// การ์ด Flex แบบ bubble หัวข้อ / รายการ "ชื่อ: ค่า" / ปุ่มเปิด LIFF (ถ้ามี)
function flexCard(altText: string, title: string, rows: [string, string][], button?: { label: string; url: string | null }) {
  return {
    type: "flex",
    altText, // ข้อความที่ขึ้นในแจ้งเตือนและรายการแชท 
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        contents: [
          { type: "text", text: title, weight: "bold", size: "lg", wrap: true },
          ...rows.map(([label, value]) => ({
            type: "box",
            layout: "horizontal",
            contents: [
              { type: "text", text: label, size: "sm", color: "#888888", flex: 2 },
              { type: "text", text: value, size: "sm", wrap: true, flex: 3 },
            ],
          })),
        ],
      },
      ...(button?.url && {
        footer: {
          type: "box",
          layout: "vertical",
          contents: [
            { type: "button", style: "primary", action: { type: "uri", label: button.label, uri: button.url } }, // [E]
          ],
        },
      }),
    },
  };
}

// ส่งการ์ด แต่ส่งไม่สำเร็จจะไม่ทำให้งานหลักล้ม (บันทึก DB ไปแล้ว แค่ log ไว้)
async function notify(lineUserId: string | null, message: object) {
  if (!lineUserId) return; // ลูกค้ายังไม่เคยเข้า LIFF = ไม่มี LINE User ID
  try {
    await sendLineMessage(lineUserId, [message]);
  } catch (e) {
    console.error("แจ้งเตือน LINE ไม่สำเร็จ:", (e as Error).message);
  }
}

// 1 แจ้งเตือนการสร้างใบเสนอราคา (มีใบเสนอราคาเข้า) Activity Diagram 3-4 "แจ้งเตือนลูกค้าผ่าน LINE OA"
export async function notifyQuotationCreated(quotationId: number) {
  //ดึงข้อมูลจาก quotation ที่ line_user_id 
   const q = await prisma.quotation.findUnique({
              where:{quotation_id: quotationId},
              select:{
                flowaccount_serial: true,
                total_amount: true,
                deposit_amount: true,
                price_estimate: { select:
                     { customer: { select: { line_user_id: true } } } },
              },
   })
   if (!q) return; // ไม่เจอใบเสนอราคา = ไม่มีอะไรให้แจ้ง

   const serial = q.flowaccount_serial ?? `Q${quotationId}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   const message = flexCard(
  `ใบเสนอราคา ${serial}`,
  "ออกใบเสนอราคาแล้ว",
  [
    ["เลขที่", serial],
    ["ยอดเงิน", `฿${baht(Number(q.total_amount))}`],
    ["ยอดมัดจำ", `฿${baht(Number(q.deposit_amount))}`],
  ],
  {
    label: "ดูใบเสนอราคา",
    url: liffUrl(`documents/quotations/${quotationId}`)
  }
);
   await notify(q.price_estimate.customer.line_user_id, message)

}

// 1.2 แจ้งเตือนการแก้ไขใบเสนอราคา (ลูกค้าแจ้งแก้ ร้านแก้แล้วส่งใหม่) Use Case 15 Alternate Flow, Activity Diagram 3-4
//   เรียกหลังแอดมินแก้สำเร็จ (PUT /api/admin/quotations/{id}) ลูกค้าต้องตรวจสอบและยืนยันใหม่
//   note = สิ่งที่ลูกค้าแจ้งแก้ ต้องส่งมาจาก route เพราะ route ล้าง change_request_note ใน DB ไปแล้วก่อนเรียกฟังก์ชันนี้
export async function notifyQuotationRevised(quotationId: number, note: string | null) {
    //ดึงข้อมูลจาก quotation ที่ line_user_id
   const q = await prisma.quotation.findUnique({
              where:{quotation_id: quotationId},
              select:{
                flowaccount_serial: true,
                total_amount: true,
                deposit_amount: true,
                price_estimate: { select:
                     { customer: { select: { line_user_id: true } } } },
              },
   })
   if (!q) return; // ไม่เจอใบเสนอราคา = ไม่มีอะไรให้แจ้ง

   const serial = q.flowaccount_serial ?? `Q${quotationId}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   const message = flexCard(
  `ใบเสนอราคา ${serial}`,
  "แก้ไขใบเสนอราคาแล้ว กรุณาตรวจสอบและยืนยันอีกครั้ง",
  [
    ["เลขที่", serial],
    ["ยอดเงิน", `฿${baht(Number(q.total_amount))}`], // ราคาอาจเปลี่ยนหลังแก้
    ["ยอดมัดจำ", `฿${baht(Number(q.deposit_amount))}`],
    ["ที่แจ้งแก้ไข", note ?? "-"], // ลูกค้าต้องพิมพ์ note ตอนขอแก้อยู่แล้ว "-" กันไว้เผื่อ (LINE ไม่รับข้อความว่าง)
  ],
  {
    label: "ดูใบเสนอราคา",
    url: liffUrl(`documents/quotations/${quotationId}`)
  }
);
   await notify(q.price_estimate.customer.line_user_id, message)
}

// 2 ใบสัญญาซื้อขาย (Use Case 15 ข้อ 3) สถานะดูจากคอลัมน์ใน Data Dictionary ตารางที่ 3-34
// แจ้งเตือนการส่งใบสัญญาซื้อขาย 
// ใบสัญญาไม่มีเลขเอกสารของตัวเอง (ไม่ได้ออกใน FA) เลยอ้างเลขใบเสนอราคาแทน
export async function notifyContractSent(contractId: number) {
   const c = await prisma.contract.findUnique({
              where:{contract_id: contractId},
              select:{
                quotation: { select: {
                  quotation_id: true,
                  flowaccount_serial: true,
                  price_estimate: { select:
                       { customer: { select: { line_user_id: true } } } },
                } },
              },
   })
   if (!c) return; // ไม่เจอใบสัญญา = ไม่มีอะไรให้แจ้ง

   const serial = c.quotation.flowaccount_serial ?? `Q${c.quotation.quotation_id}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   const message = flexCard(
  `ใบสัญญาซื้อขาย ${serial}`,
  "ร้านส่งใบสัญญาซื้อขายแล้ว กรุณาเซ็นและส่งกลับ",
  [
    ["ใบเสนอราคา", serial],
  ],
  {
    label: "ดูใบสัญญา",
    url: liffUrl("documents?type=contracts") // ใบสัญญาอยู่ในแท็บของหน้าเอกสาร ยังไม่มีหน้าแยกรายใบ
  }
);
   await notify(c.quotation.price_estimate.customer.line_user_id, message)
}

// 2.2 แอดมินตรวจแล้วไม่ถูกต้อง ให้ลูกค้าแก้แล้วส่งใหม่
//   note = สิ่งที่แอดมินให้แก้ (route บังคับว่าต้องพิมพ์ ไม่เป็นค่าว่าง)
export async function notifyContractRejected(contractId: number, note: string) {
   const c = await prisma.contract.findUnique({
              where:{contract_id: contractId},
              select:{
                quotation: { select: {
                  quotation_id: true,
                  flowaccount_serial: true,
                  price_estimate: { select:
                       { customer: { select: { line_user_id: true } } } },
                } },
              },
   })
   if (!c) return; // ไม่เจอใบสัญญา = ไม่มีอะไรให้แจ้ง

   const serial = c.quotation.flowaccount_serial ?? `Q${c.quotation.quotation_id}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   const message = flexCard(
  `ใบสัญญาซื้อขาย ${serial}`,
  "ใบสัญญาที่ส่งมายังไม่ถูกต้อง กรุณาแก้แล้วส่งใหม่",
  [
    ["ใบเสนอราคา", serial],
    ["ที่ต้องแก้", note],
  ],
  {
    label: "ส่งใบสัญญาใหม่",
    url: liffUrl("documents?type=contracts")
  }
);
   await notify(c.quotation.price_estimate.customer.line_user_id, message)
}

// 3 แอดมินยืนยันใบสัญญาที่ลูกค้าเซ็นแล้ว (หลักฐานถูกต้อง)
export async function notifyContractConfirmed(contractId: number) {
  //ดึงข้อมูลจาก contract → quotation → price_estimate → customer เพื่อเอา line_user_id
   const c = await prisma.contract.findUnique({
              where:{contract_id: contractId},
              select:{
                quotation: { select: {
                  quotation_id: true,
                  flowaccount_serial: true,
                  price_estimate: { select:
                       { customer: { select: { line_user_id: true } } } },
                } },
              },
   })
   if (!c) return; // ไม่เจอใบสัญญา = ไม่มีอะไรให้แจ้ง

   const serial = c.quotation.flowaccount_serial ?? `Q${c.quotation.quotation_id}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   const message = flexCard(
  `ใบสัญญาซื้อขาย ${serial}`,
  "ร้านตรวจสอบใบสัญญาเรียบร้อยแล้ว",
  [
    ["ใบเสนอราคา", serial],
  ],
  {
    label: "ดูใบสัญญา",
    url: liffUrl("documents?type=contracts")
  }
);
   await notify(c.quotation.price_estimate.customer.line_user_id, message)
}

// 4 แจ้งเตือนการออกใบแจ้งหนี้ (มัดจำ/ยอดคงเหลือ) ขอบเขต 1.3.6.2, Activity Diagram 3-4/3-5 "แจ้งเตือนลูกค้าผ่าน LINE OA"
//   ตอนนี้ออกได้แค่มัดจำ (type "deposit") · ยอดคงเหลือ (type "balance") ทำทีหลัง ข้อความรองรับไว้แล้ว
export async function notifyInvoiceIssued(invoiceId: number) {
  //ดึงข้อมูลจาก invoice → quotation → price_estimate → customer เพื่อเอา line_user_id
   const invoice = await prisma.invoice.findUnique({
              where:{invoice_id: invoiceId},
              select:{
                type: true,
                amount: true,
                due_date: true,
                flowaccount_serial: true,
                quotation: { select: {
                  flowaccount_serial: true,
                  price_estimate: { select:
                       { customer: { select: { line_user_id: true } } } },
                } },
              },
   })
   if (!invoice) return; // ไม่เจอใบแจ้งหนี้ = ไม่มีอะไรให้แจ้ง

   const serial = invoice.flowaccount_serial ?? `INV${invoiceId}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
   let label = "ยอดคงเหลือ";
   if (invoice.type === "deposit") label = "ค่ามัดจำ";
   // due_date เก็บเป็นวันที่ล้วน → แสดงแบบไทย เช่น 29 ธ.ค. 2569
   const dueText = invoice.due_date.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
   const message = flexCard(
  `ใบแจ้งหนี้ ${serial}`,
  `ร้านออกใบแจ้งหนี้${label}แล้ว กรุณาชำระเงิน`,
  [
    ["เลขที่", serial],
    ["ใบเสนอราคา", invoice.quotation.flowaccount_serial ?? "-"],
    [label, `฿${baht(Number(invoice.amount))}`],
    ["ครบกำหนด", dueText],
  ],
  {
    label: "ดูใบแจ้งหนี้",
    url: liffUrl("documents?type=invoices") // ใบแจ้งหนี้อยู่ในแท็บของหน้าเอกสาร ยังไม่มีหน้าแยกรายใบ
  }
);
   await notify(invoice.quotation.price_estimate.customer.line_user_id, message)
}

// ร้านได้รับเงินแล้ว ใช้ทั้ง QR (webhook) และเงินสด (แอดมิน) · เรียกหลังบันทึก paid สำเร็จแล้วเท่านั้น
export async function notifyPaymentReceived(paymentId: number) {
  const payment = await prisma.payment.findUnique({
    where: { payment_id: paymentId },
    select: {
      amount: true,
      pay_method: true,
      paid_at: true,
      invoice: { select: {
        invoice_id: true,
        type: true,
        flowaccount_serial: true,
        quotation: { select: { price_estimate: { select: { customer: { select: { line_user_id: true } } } } } },
      } },
    },
  });
  if (!payment || !payment.paid_at) return; // ไม่เจอ หรือยังไม่จ่าย = ไม่มีอะไรให้แจ้ง

  const invoice = payment.invoice;
  const serial = invoice.flowaccount_serial ?? `INV${invoice.invoice_id}`; // ยังไม่มีเลขจาก FA ใช้เลขฝั่งเราแทน
  let label = "ยอดคงเหลือ";
  if (invoice.type === "deposit") label = "ค่ามัดจำ";
  let method = "เงินสด";
  if (payment.pay_method === "qr_code") method = "QR พร้อมเพย์";
  // เวลาไทย เช่น 31 ธ.ค. 2569 14:30
  const paidText = payment.paid_at.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

  const message = flexCard(
    `ร้านได้รับ${label}แล้ว`,
    "ได้รับชำระเงินแล้ว",
    [
      ["ใบแจ้งหนี้", serial],
      [label, `฿${baht(Number(payment.amount))}`],
      ["ช่องทาง", method],
      ["เวลา", paidText],
    ],
    { label: "ดูใบแจ้งหนี้", url: liffUrl("documents?type=invoices") },
  );
  await notify(invoice.quotation.price_estimate.customer.line_user_id, message);
}

// สถานะงานเปลี่ยน (ใช้ได้ทุกสถานะ ตั้งแต่งานถูกสร้าง) · เรียกหลังบันทึกงานสำเร็จแล้วเท่านั้น
//   งาน 21 สถานะ pending → การ์ด "งาน: #21 / สถานะ: รอดำเนินการ"
export async function notifyJobStatus(jobId: number) {
  const job = await prisma.job.findUnique({
    where: { job_id: jobId },
    select: {
      status: true,
      quotation: { select: { price_estimate: { select: { customer: { select: { line_user_id: true } } } } } },
    },
  });
  if (!job) return; // ไม่เจองาน = ไม่มีอะไรให้แจ้ง

  const [statusText] = JOB_STATUS[job.status]; // ["รอดำเนินการ", "amber"] → เอาแค่ชื่อสถานะ
  // TODO: ใส่ปุ่ม "ดูสถานะงาน" ตอนทำหน้า /liff/jobs เสร็จ (ตอนนี้ยังไม่มีหน้าให้เปิด)
  const message = flexCard(
    `งาน #${jobId}: ${statusText}`,
    "อัปเดตสถานะงาน",
    [
      ["งาน", `#${jobId}`],
      ["สถานะ", statusText],
    ],
  );
  await notify(job.quotation.price_estimate.customer.line_user_id, message);
}

// ออกใบกำกับภาษีและใบเสร็จแล้ว (ออกพร้อมกัน จึงแจ้งการ์ดเดียว) · เรียกหลังบันทึกใบเสร็จสำเร็จแล้วเท่านั้น
export async function notifyReceiptIssued(receiptId: number) {
  const receipt = await prisma.receipt.findUnique({
    where: { receipt_id: receiptId },
    select: {
      flowaccount_serial: true,
      payment: { select: {
        amount: true,
        tax_invoice: { select: { flowaccount_serial: true } },
        invoice: { select: {
          type: true,
          quotation: { select: { price_estimate: { select: { customer: { select: { line_user_id: true } } } } } },
        } },
      } },
    },
  });
  if (!receipt) return; // ไม่เจอใบเสร็จ = ไม่มีอะไรให้แจ้ง

  const payment = receipt.payment;
  let label = "ยอดคงเหลือ";
  if (payment.invoice.type === "deposit") label = "ค่ามัดจำ";

  const message = flexCard(
    "ร้านออกใบกำกับภาษีและใบเสร็จแล้ว",
    "ออกใบกำกับภาษีและใบเสร็จแล้ว",
    [
      ["ใบกำกับภาษี", payment.tax_invoice?.flowaccount_serial ?? "-"],
      ["ใบเสร็จ", receipt.flowaccount_serial ?? "-"],
      [label, `฿${baht(Number(payment.amount))}`],
    ],
    { label: "ดูเอกสาร", url: liffUrl("documents?type=receipts") },
  );
  await notify(payment.invoice.quotation.price_estimate.customer.line_user_id, message);
}
