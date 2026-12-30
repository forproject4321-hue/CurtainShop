// ข้อมูลฝั่งลูกค้า: ทุก query กรองด้วย customer_id ของคนที่ login เท่านั้น
//   ผลลัพธ์ทุกฟังก์ชันหน้าตาเหมือนตอนใช้ SQL (ชื่อช่องเดิม) หน้า LIFF ไม่ต้องแก้
//   ตัวเลขเงิน (Decimal) → number · เลขเอกสาร FlowAccount (BigInt) → ข้อความ (JSON ส่ง BigInt ไม่ได้)
import "server-only";
import { prisma } from "./prisma";
import type { Prisma } from "./generated/prisma/client";

// ============================================================
// บล็อก 1: ตัวช่วย
// ============================================================
// เงื่อนไข "ใบเสนอราคานี้เป็นของลูกค้าคนนี้" ใช้ซ้ำทุก query
//   (ใบเสนอราคา → ใบประเมินราคา → customer_id)
function ownedBy(customerId: number) {
  return { price_estimate: { customer_id: customerId } };
}

// ช่อง JSON (เช่น quotation.details) → object · ว่าง / ไม่ใช่ object → {}
function asDetails(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

// ข้อความจาก details เช่น project_name · ไม่มี / ไม่ใช่ข้อความ → null
//   { project_name: "บ้านคุณสมชาย" } → "บ้านคุณสมชาย" · {} → null
function detailText(details: unknown, key: string): string | null {
  const value = asDetails(details)[key];
  if (typeof value === "string") {
    return value;
  }
  return null;
}

// ค่าใน details (object / array) · ไม่มี → null
//   { customer: { name: "..." } } → { name: "..." } · {} → null
function detailValue(details: unknown, key: string): unknown {
  const value = asDetails(details)[key];
  if (value === undefined) {
    return null;
  }
  return value;
}

// ลูกค้าขอใบกำกับภาษีไหม: ดู details.want_tax_invoice ก่อน ไม่มีค่อยดู details.customer.want_tax_invoice (ใบเก่า)
//   { want_tax_invoice: true } → true · { customer: { want_tax_invoice: true } } → true · {} → false
function wantsTaxInvoice(details: unknown): boolean {
  const quotationDetails = asDetails(details);
  let value = quotationDetails.want_tax_invoice;
  if (value === undefined || value === null) {
    value = asDetails(quotationDetails.customer).want_tax_invoice;
  }
  return value === true || value === "true";
}

// เลขเอกสาร FlowAccount: BigInt → ข้อความ · ไม่มี → null   103632360n → "103632360"
function recordIdText(recordId: bigint | null): string | null {
  if (recordId === null) {
    return null;
  }
  return recordId.toString();
}

// ============================================================
// บล็อก 2: ใบแจ้งหนี้ของลูกค้า + สถานะชำระ + QR ที่ค้างอยู่ (ถ้ามี)
// ============================================================
//   invoiceId = null → ทุกใบ · newestFirst = true → ใบใหม่ก่อน / false → เรียงตามวันครบกำหนด
async function findInvoices(customerId: number, invoiceId: number | null, newestFirst: boolean) {
  let where: Prisma.invoiceWhereInput = { quotation: ownedBy(customerId) };
  if (invoiceId !== null) {
    where = { quotation: ownedBy(customerId), invoice_id: invoiceId };
  }

  let orderBy: Prisma.invoiceOrderByWithRelationInput[] = [{ due_date: "asc" }, { invoice_id: "asc" }];
  if (newestFirst) {
    orderBy = [{ invoice_id: "desc" }];
  }

  const invoices = await prisma.invoice.findMany({
    where: where,
    orderBy: orderBy,
    include: {
      quotation: { select: { quotation_id: true, flowaccount_serial: true, total_amount: true, details: true } },
      payment: { select: { payment_id: true, status: true, pay_method: true }, orderBy: { payment_id: "desc" } },
    },
  });

  const rows = [];
  for (const invoice of invoices) {
    // จ่ายแล้วหรือยัง = มี payment ที่ status "paid"
    const isPaid = invoice.payment.some((payment) => payment.status === "paid");
    // QR ที่สร้างไว้แต่ยังไม่จ่าย (ล่าสุด) · payment เรียง id มากไปน้อยแล้ว ตัวแรกที่เจอ = ล่าสุด
    const pending = invoice.payment.find((payment) => payment.status === "pending" && payment.pay_method === "qr_code");

    let pendingPaymentId = null;
    if (pending !== undefined) {
      pendingPaymentId = pending.payment_id;
    }

    rows.push({
      invoice_id: invoice.invoice_id,
      status: invoice.status,
      type: invoice.type,
      amount: Number(invoice.amount),
      due_date: invoice.due_date,
      flowaccount_serial: invoice.flowaccount_serial,
      flowaccount_record_id: recordIdText(invoice.flowaccount_record_id),
      quotation_id: invoice.quotation.quotation_id,
      qt_serial: invoice.quotation.flowaccount_serial,
      total_amount: Number(invoice.quotation.total_amount),
      project_name: detailText(invoice.quotation.details, "project_name"),
      is_paid: isPaid,
      pending_payment_id: pendingPaymentId,
    });
  }
  return rows;
}

export async function customerInvoices(customerId: number) {
  return findInvoices(customerId, null, false);
}

export async function customerInvoice(customerId: number, invoiceId: number) {
  const rows = await findInvoices(customerId, invoiceId, false);
  return rows[0] ?? null;
}

// ============================================================
// บล็อก 3: การชำระเงิน
// ============================================================
// ประวัติการชำระเงิน (Use Case 10) เรียงตามวันที่ชำระล่าสุดก่อน
export async function customerPaymentHistory(customerId: number) {
  const payments = await prisma.payment.findMany({
    where: { status: "paid", invoice: { quotation: ownedBy(customerId) } },
    orderBy: { paid_at: "desc" },
    include: {
      invoice: { select: { type: true, flowaccount_serial: true, quotation: { select: { flowaccount_serial: true, details: true } } } },
      receipt: { select: { flowaccount_serial: true, flowaccount_record_id: true } },
      tax_invoice: { select: { flowaccount_serial: true, flowaccount_record_id: true } },
    },
  });

  const rows = [];
  for (const payment of payments) {
    // เลขใบกำกับภาษีโชว์เฉพาะลูกค้าที่ขอใบกำกับภาษี
    let taxSerial = null;
    if (payment.tax_invoice !== null && wantsTaxInvoice(payment.invoice.quotation.details)) {
      taxSerial = payment.tax_invoice.flowaccount_serial;
    }

    rows.push({
      payment_id: payment.payment_id,
      amount: Number(payment.amount),
      pay_method: payment.pay_method,
      paid_at: payment.paid_at,
      type: payment.invoice.type,
      inv_serial: payment.invoice.flowaccount_serial,
      qt_serial: payment.invoice.quotation.flowaccount_serial,
      receipt_serial: payment.receipt?.flowaccount_serial ?? null,
      tax_serial: taxSerial,
      receipt_record_id: recordIdText(payment.receipt?.flowaccount_record_id ?? null),
      tax_record_id: recordIdText(payment.tax_invoice?.flowaccount_record_id ?? null),
    });
  }
  return rows;
}

// payment ของลูกค้าคนนี้เท่านั้น · ไม่ใช่ของลูกค้าคนนี้ / ไม่มี → null
export async function customerPayment(customerId: number, paymentId: number) {
  const payment = await prisma.payment.findFirst({
    where: { payment_id: paymentId, invoice: { quotation: ownedBy(customerId) } },
  });
  if (payment === null) {
    return null;
  }
  return { ...payment, amount: Number(payment.amount) };
}

// ============================================================
// บล็อก 4: ใบเสนอราคาของลูกค้า + มีใบแจ้งหนี้แล้วหรือยัง
// ============================================================
//   มีใบแจ้งหนี้แล้ว = ร้านดำเนินการต่อแล้ว ยืนยันผ่าน FlowAccount ไม่ได้
//   quotationId = null → ทุกใบ (ใหม่ก่อน)
async function findQuotations(customerId: number, quotationId: number | null) {
  let where: Prisma.quotationWhereInput = ownedBy(customerId);
  if (quotationId !== null) {
    where = { ...ownedBy(customerId), quotation_id: quotationId };
  }

  const quotations = await prisma.quotation.findMany({
    where: where,
    orderBy: { created_at: "desc" },
    include: { invoice: { select: { invoice_id: true } } },
  });

  const rows = [];
  for (const quotation of quotations) {
    rows.push({
      quotation_id: quotation.quotation_id,
      serial: quotation.flowaccount_serial,
      record_id: recordIdText(quotation.flowaccount_record_id),
      total_amount: Number(quotation.total_amount),
      deposit_amount: Number(quotation.deposit_amount),
      created_at: quotation.created_at,
      confirmed_at: quotation.confirmed_at,
      project_name: detailText(quotation.details, "project_name"),
      set_count: quotation.set_count, // จำนวนชุด (คอลัมน์ quotation.set_count)
      status: quotation.status,                           // pending / changes_requested / accepted / rejected
      change_request_note: quotation.change_request_note, // ข้อความที่ลูกค้าแจ้งแก้ · ไม่มีเรื่องค้าง = null
      buyer: detailValue(quotation.details, "customer"), // ข้อมูลผู้ซื้อที่คัดลอกไว้ตอนออกใบเสนอราคา (lib/documents.ts buyerSnapshot)
      has_invoice: quotation.invoice.length > 0,
    });
  }
  return rows;
}

export async function customerQuotation(customerId: number, quotationId: number) {
  const rows = await findQuotations(customerId, quotationId);
  return rows[0] ?? null;
}

// ============================================================
// บล็อก 5: เอกสารทั้งหมดของลูกค้า แยกตามประเภท (Use Case 8)
// ============================================================
// ใบกำกับภาษี (เฉพาะลูกค้าที่ขอใบกำกับภาษี) ใหม่ก่อน
async function findTaxInvoices(customerId: number) {
  const taxInvoices = await prisma.tax_invoice.findMany({
    where: { payment: { invoice: { quotation: ownedBy(customerId) } } },
    orderBy: { created_at: "desc" },
    include: {
      payment: { select: { amount: true, invoice: { select: { type: true, quotation: { select: { flowaccount_serial: true, details: true } } } } } },
    },
  });

  const rows = [];
  for (const taxInvoice of taxInvoices) {
    const quotation = taxInvoice.payment.invoice.quotation;
    if (!wantsTaxInvoice(quotation.details)) continue;
    rows.push({
      tax_invoice_id: taxInvoice.tax_invoice_id,
      serial: taxInvoice.flowaccount_serial,
      record_id: recordIdText(taxInvoice.flowaccount_record_id),
      created_at: taxInvoice.created_at,
      amount: Number(taxInvoice.payment.amount),
      type: taxInvoice.payment.invoice.type,
      qt_serial: quotation.flowaccount_serial,
    });
  }
  return rows;
}

// ใบเสร็จ ใหม่ก่อน
async function findReceipts(customerId: number) {
  const receipts = await prisma.receipt.findMany({
    where: { payment: { invoice: { quotation: ownedBy(customerId) } } },
    orderBy: { created_at: "desc" },
    include: {
      payment: { select: { amount: true, pay_method: true, invoice: { select: { type: true, quotation: { select: { flowaccount_serial: true } } } } } },
    },
  });

  const rows = [];
  for (const receipt of receipts) {
    rows.push({
      receipt_id: receipt.receipt_id,
      serial: receipt.flowaccount_serial,
      record_id: recordIdText(receipt.flowaccount_record_id),
      created_at: receipt.created_at,
      amount: Number(receipt.payment.amount),
      pay_method: receipt.payment.pay_method,
      type: receipt.payment.invoice.type,
      qt_serial: receipt.payment.invoice.quotation.flowaccount_serial,
    });
  }
  return rows;
}

// สัญญา ใหม่ก่อน
async function findContracts(customerId: number) {
  const contracts = await prisma.contract.findMany({
    where: { quotation: ownedBy(customerId) },
    orderBy: { created_at: "desc" },
    include: { quotation: { select: { flowaccount_serial: true, details: true } } },
  });

  const rows = [];
  for (const contract of contracts) {
    rows.push({
      contract_id: contract.contract_id,
      created_at: contract.created_at,
      file_url: contract.file_url,
      signed_file_url: contract.signed_file_url,
      signed_at: contract.signed_at,
      status: contract.status,
      review_note: contract.review_note, // ร้านส่งกลับให้เซ็นใหม่ · ไม่มี = null
      qt_serial: contract.quotation.flowaccount_serial,
    });
  }
  return rows;
}

export async function customerDocuments(customerId: number) {
  const [quotations, invoices, taxInvoices, receipts, contracts] = await Promise.all([
    findQuotations(customerId, null),
    findInvoices(customerId, null, true),
    findTaxInvoices(customerId),
    findReceipts(customerId),
    findContracts(customerId),
  ]);
  return { quotations, invoices, tax_invoices: taxInvoices, receipts, contracts };
}

// ============================================================
// บล็อก 6: เอกสาร FlowAccount (recordId) เป็นของลูกค้าคนนี้หรือไม่ กันขอลิงก์เอกสารของคนอื่น
// ============================================================
//   ของลูกค้าคนนี้ → true · ของคนอื่น / ไม่มี / ประเภทที่ไม่รู้จัก → false
export async function ownsDocument(customerId: number, docType: string, recordId: number) {
  if (docType === "quotations") {
    const quotation = await prisma.quotation.findFirst({
      where: { flowaccount_record_id: recordId, ...ownedBy(customerId) },
      select: { quotation_id: true },
    });
    return quotation !== null;
  }

  if (docType === "billing-notes") {
    const invoice = await prisma.invoice.findFirst({
      where: { flowaccount_record_id: recordId, quotation: ownedBy(customerId) },
      select: { invoice_id: true },
    });
    return invoice !== null;
  }

  if (docType === "tax-invoices") {
    const taxInvoice = await prisma.tax_invoice.findFirst({
      where: { flowaccount_record_id: recordId, payment: { invoice: { quotation: ownedBy(customerId) } } },
      select: { payment: { select: { invoice: { select: { quotation: { select: { details: true } } } } } } },
    });
    // ใบกำกับภาษีเปิดได้เฉพาะลูกค้าที่ขอใบกำกับภาษี (เหมือนรายการในบล็อก 5)
    return taxInvoice !== null && wantsTaxInvoice(taxInvoice.payment.invoice.quotation.details);
  }

  if (docType === "receipts") {
    const receipt = await prisma.receipt.findFirst({
      where: { flowaccount_record_id: recordId, payment: { invoice: { quotation: ownedBy(customerId) } } },
      select: { receipt_id: true },
    });
    return receipt !== null;
  }

  return false;
}

// ============================================================
// บล็อก 7: งานของลูกค้า ตามตาราง Job (Use Case 8) + นัดช่างครั้งถัดไป
// ============================================================
//   งานถูกสร้างเมื่อชำระมัดจำแล้ว ใบเสนอราคาที่ยังไม่มีงานจึงไม่แสดงที่นี่ (ดูได้ที่หน้าเอกสาร)
//   เรียง: งานที่ยังไม่ปิดก่อน แล้วค่อยงานที่ปิดแล้ว (ในกลุ่มเดียวกัน ใหม่ก่อน)
export async function customerJobs(customerId: number) {
  const jobs = await prisma.job.findMany({
    where: { quotation: ownedBy(customerId) },
    orderBy: { created_at: "desc" },
    include: {
      quotation: { select: { quotation_id: true, flowaccount_serial: true, total_amount: true, details: true } },
      // นัดครั้งถัดไป = นัดที่ยังไม่ถึง ที่ใกล้ที่สุด
      job_schedule: { where: { work_time: { gte: new Date() } }, orderBy: { work_time: "asc" }, take: 1, select: { work_time: true } },
    },
  });

  const rows = [];
  for (const job of jobs) {
    rows.push({
      job_id: job.job_id,
      status: job.status,
      created_at: job.created_at,
      started_at: job.started_at,
      completed_at: job.completed_at,
      quotation_id: job.quotation.quotation_id,
      qt_serial: job.quotation.flowaccount_serial,
      total_amount: Number(job.quotation.total_amount),
      project_name: detailText(job.quotation.details, "project_name"),
      next_visit: job.job_schedule[0]?.work_time ?? null,
    });
  }

  const openJobs = rows.filter((job) => job.status !== "closed");
  const closedJobs = rows.filter((job) => job.status === "closed");
  return [...openJobs, ...closedJobs];
}
