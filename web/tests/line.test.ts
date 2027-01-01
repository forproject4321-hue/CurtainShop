// ทดสอบการ์ดแจ้งเตือน LINE (lib/line.ts)
//   notifyQuotationCreated / notifyQuotationRevised       ใบเสนอราคา
//   notifyContractSent / notifyContractRejected / notifyContractConfirmed   ใบสัญญา
//   notifyInvoiceIssued                                   ใบแจ้งหนี้
//   notifyPaymentReceived                                 ได้รับชำระเงิน
//   notifyJobStatus                                       สถานะงาน
//   notifyReceiptIssued                                   ใบกำกับภาษี + ใบเสร็จ (การ์ดเดียว)
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ส่ง LINE จริง: จำลอง prisma และ fetch
import {
  notifyQuotationCreated,
  notifyQuotationRevised,
  notifyContractSent,
  notifyContractRejected,
  notifyContractConfirmed,
  notifyInvoiceIssued,
  notifyPaymentReceived,
  notifyJobStatus,
  notifyReceiptIssued,
} from "@/lib/line";
import { prisma } from "@/lib/prisma";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/prisma", () => ({
  prisma: {
    quotation: { findUnique: jest.fn() },
    contract: { findUnique: jest.fn() },
    invoice: { findUnique: jest.fn() },
    payment: { findUnique: jest.fn() },
    job: { findUnique: jest.fn() },
    receipt: { findUnique: jest.fn() },
  },
}));

const findQuotation = prisma.quotation.findUnique as jest.Mock;
const findContract = prisma.contract.findUnique as jest.Mock;
const findInvoice = prisma.invoice.findUnique as jest.Mock;
const findPayment = prisma.payment.findUnique as jest.Mock;
const findJob = prisma.job.findUnique as jest.Mock;
const findReceipt = prisma.receipt.findUnique as jest.Mock;
const fetchMock = jest.fn();

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const LIFF_ID = "1234-abcd";
const LINE_USER_ID = "U1234567890";

// ใบเสนอราคา 12 ที่ select มาแล้ว (หน้าตาเหมือนที่ prisma ส่งกลับ)
const QUOTATION = {
  quotation_id: 12,
  flowaccount_serial: "QT2026120001",
  total_amount: 12500,
  deposit_amount: 6250,
  price_estimate: { customer: { line_user_id: LINE_USER_ID } },
};

// ใบสัญญา 5 ของใบเสนอราคา 12
const CONTRACT = { quotation: QUOTATION };

// ใบแจ้งหนี้มัดจำ 40 ของใบเสนอราคา 12 (due_date เป็นวันที่ล้วน เหมือนคอลัมน์ @db.Date)
const INVOICE = {
  type: "deposit",
  amount: 6250,
  due_date: new Date("2026-12-29"),
  flowaccount_serial: "BN2026120001",
  quotation: QUOTATION,
};

// การ์ดที่ส่งไป LINE ครั้งแรก → { to, altText, title, rows, buttonLabel, buttonUrl }
//   rows เช่น [["เลขที่", "QT2026120001"], ["ยอดเงิน", "฿12,500.00"]]
function sentCard() {
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  const message = body.messages[0];
  const lines = message.contents.body.contents;   // [หัวการ์ด, แถว 1, แถว 2, ...]
  const rowBoxes = lines.slice(1);
  const rows = rowBoxes.map((row: { contents: { text: string }[] }) => [row.contents[0].text, row.contents[1].text]);
  const button = message.contents.footer?.contents[0].action; // การ์ดสถานะงานยังไม่มีปุ่ม
  return {
    to: body.to,
    altText: message.altText,
    title: lines[0].text,
    rows: rows,
    buttonLabel: button?.label,
    buttonUrl: button?.uri,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_LIFF_ID = LIFF_ID;
  process.env.LINE_CHANNEL_ACCESS_TOKEN = "test-token";
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({ ok: true });       // LINE รับ
  findQuotation.mockResolvedValue(QUOTATION);
  findContract.mockResolvedValue(CONTRACT);
  findInvoice.mockResolvedValue(INVOICE);
});

// TODO: เทียบเลข UC กับเล่ม (แจ้งเตือนลูกค้าผ่าน LINE OA · Activity Diagram 3-4)
const LINE = { code: "LINE", ref: "UC 15", verified: false };

// ============================================================
// บล็อก 2: ใบเสนอราคา
// ============================================================
describe("แจ้งเตือนใบเสนอราคา", () => {
  testCase(LINE, {
    no: "01",
    category: "Notification",
    scenario: "ออกใบเสนอราคา → ส่งการ์ดเลขที่ ยอดเงิน มัดจำ ไปหาลูกค้า",
    prerequisites: "ใบเสนอราคา 12 มีเลข FA · ลูกค้ามี LINE User ID",
    data: "quotationId = 12",
    steps: ["เรียก notifyQuotationCreated(12)", "ตรวจการ์ดที่ส่งไป LINE"],
    expected: "ส่งถึง U1234567890 · แถว เลขที่ / ยอดเงิน / ยอดมัดจำ · ปุ่มเปิดหน้าใบเสนอราคา 12",
  }, async () => {
    await notifyQuotationCreated(12);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.altText).toBe("ใบเสนอราคา QT2026120001");
    expect(card.title).toBe("ออกใบเสนอราคาแล้ว");
    expect(card.rows).toEqual([
      ["เลขที่", "QT2026120001"],
      ["ยอดเงิน", "฿12,500.00"],
      ["ยอดมัดจำ", "฿6,250.00"],
    ]);
    expect(card.buttonUrl).toBe(`https://liff.line.me/${LIFF_ID}/documents/quotations/12`);
  });

  testCase(LINE, {
    no: "02",
    category: "Notification",
    scenario: "ยังไม่มีเลขจาก FA → ใช้เลข Q{id} แทน",
    prerequisites: "ใบเสนอราคา 12 flowaccount_serial = null",
    data: "quotationId = 12",
    steps: ["เรียก notifyQuotationCreated(12)"],
    expected: "เลขที่ = Q12",
  }, async () => {
    findQuotation.mockResolvedValue({ ...QUOTATION, flowaccount_serial: null });
    await notifyQuotationCreated(12);
    expect(sentCard().rows[0]).toEqual(["เลขที่", "Q12"]);
  });

  testCase(LINE, {
    no: "03",
    category: "Notification",
    scenario: "ไม่พบใบเสนอราคา → ไม่ส่งอะไร",
    prerequisites: "ไม่มีใบเสนอราคา 99",
    data: "quotationId = 99",
    steps: ["เรียก notifyQuotationCreated(99)"],
    expected: "ไม่เรียก LINE",
  }, async () => {
    findQuotation.mockResolvedValue(null);
    await notifyQuotationCreated(99);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  testCase(LINE, {
    no: "04",
    category: "Notification",
    scenario: "LINE ส่งไม่สำเร็จ → ไม่ throw (งานหลักไม่ล้ม) แค่ log",
    prerequisites: "LINE ตอบ 400",
    data: "quotationId = 12",
    steps: ["เรียก notifyQuotationCreated(12)"],
    expected: "ฟังก์ชันจบปกติ · console.error ถูกเรียก",
  }, async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => "Invalid reply token" });
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(notifyQuotationCreated(12)).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });

  testCase(LINE, {
    no: "05",
    category: "Notification",
    scenario: "แก้ใบเสนอราคา → การ์ดบอกให้ตรวจใหม่ + โชว์สิ่งที่ลูกค้าแจ้งแก้",
    prerequisites: "ใบเสนอราคา 12 แอดมินแก้เสร็จ",
    data: "quotationId = 12 · note = ขอเปลี่ยนสีผ้าห้องนอน",
    steps: ["เรียก notifyQuotationRevised(12, note)"],
    expected: "หัวการ์ดบอกให้ตรวจสอบและยืนยันอีกครั้ง · แถวสุดท้าย ที่แจ้งแก้ไข = note",
  }, async () => {
    await notifyQuotationRevised(12, "ขอเปลี่ยนสีผ้าห้องนอน");
    const card = sentCard();
    expect(card.title).toBe("แก้ไขใบเสนอราคาแล้ว กรุณาตรวจสอบและยืนยันอีกครั้ง");
    expect(card.rows).toEqual([
      ["เลขที่", "QT2026120001"],
      ["ยอดเงิน", "฿12,500.00"],
      ["ยอดมัดจำ", "฿6,250.00"],
      ["ที่แจ้งแก้ไข", "ขอเปลี่ยนสีผ้าห้องนอน"],
    ]);
  });

  testCase(LINE, {
    no: "06",
    category: "Notification",
    scenario: "note เป็น null → แสดง \"-\" (LINE ไม่รับข้อความว่าง)",
    prerequisites: "ใบเสนอราคา 12",
    data: "quotationId = 12 · note = null",
    steps: ["เรียก notifyQuotationRevised(12, null)"],
    expected: "ที่แจ้งแก้ไข = -",
  }, async () => {
    await notifyQuotationRevised(12, null);
    expect(sentCard().rows[3]).toEqual(["ที่แจ้งแก้ไข", "-"]);
  });
});

// ============================================================
// บล็อก 3: ใบสัญญา
// ============================================================
describe("แจ้งเตือนใบสัญญา", () => {
  const CONTRACTS_URL = `https://liff.line.me/${LIFF_ID}/documents?type=contracts`;

  testCase(LINE, {
    no: "07",
    category: "Notification",
    scenario: "ส่งใบสัญญา → การ์ดให้ลูกค้าเซ็น อ้างเลขใบเสนอราคา",
    prerequisites: "ใบสัญญา 5 ของใบเสนอราคา 12",
    data: "contractId = 5",
    steps: ["เรียก notifyContractSent(5)"],
    expected: "ส่งถึงลูกค้า · แถว ใบเสนอราคา = QT2026120001 · ปุ่มเปิดแท็บใบสัญญา",
  }, async () => {
    await notifyContractSent(5);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.title).toBe("ร้านส่งใบสัญญาซื้อขายแล้ว กรุณาเซ็นและส่งกลับ");
    expect(card.rows).toEqual([["ใบเสนอราคา", "QT2026120001"]]);
    expect(card.buttonUrl).toBe(CONTRACTS_URL);
  });

  testCase(LINE, {
    no: "08",
    category: "Notification",
    scenario: "ใบสัญญาไม่ถูกต้อง → การ์ดบอกสิ่งที่ต้องแก้",
    prerequisites: "ใบสัญญา 5 แอดมินตรวจแล้วไม่ผ่าน",
    data: "contractId = 5 · note = ยังไม่ได้เซ็นหน้า 2",
    steps: ["เรียก notifyContractRejected(5, note)"],
    expected: "แถว ที่ต้องแก้ = note · ปุ่มส่งใบสัญญาใหม่",
  }, async () => {
    await notifyContractRejected(5, "ยังไม่ได้เซ็นหน้า 2");
    const card = sentCard();
    expect(card.rows).toEqual([
      ["ใบเสนอราคา", "QT2026120001"],
      ["ที่ต้องแก้", "ยังไม่ได้เซ็นหน้า 2"],
    ]);
    expect(card.buttonLabel).toBe("ส่งใบสัญญาใหม่");
    expect(card.buttonUrl).toBe(CONTRACTS_URL);
  });

  testCase(LINE, {
    no: "09",
    category: "Notification",
    scenario: "ยืนยันใบสัญญา → การ์ดแจ้งตรวจเรียบร้อย",
    prerequisites: "ใบสัญญา 5 แอดมินตรวจผ่าน",
    data: "contractId = 5",
    steps: ["เรียก notifyContractConfirmed(5)"],
    expected: "หัวการ์ด ร้านตรวจสอบใบสัญญาเรียบร้อยแล้ว",
  }, async () => {
    await notifyContractConfirmed(5);
    expect(sentCard().title).toBe("ร้านตรวจสอบใบสัญญาเรียบร้อยแล้ว");
  });

  testCase(LINE, {
    no: "10",
    category: "Notification",
    scenario: "ไม่พบใบสัญญา → ไม่ส่งอะไร",
    prerequisites: "ไม่มีใบสัญญา 99",
    data: "contractId = 99",
    steps: ["เรียก notifyContractSent / Rejected / Confirmed กับ 99"],
    expected: "ไม่เรียก LINE",
  }, async () => {
    findContract.mockResolvedValue(null);
    await notifyContractSent(99);
    await notifyContractRejected(99, "x");
    await notifyContractConfirmed(99);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: ใบแจ้งหนี้
// ============================================================
describe("แจ้งเตือนใบแจ้งหนี้", () => {
  testCase(LINE, {
    no: "11",
    category: "Notification",
    scenario: "ออกใบแจ้งหนี้มัดจำ → การ์ดบอกยอดมัดจำ + วันครบกำหนด",
    prerequisites: "ใบแจ้งหนี้ 40 (มัดจำ) ของใบเสนอราคา 12 · ลูกค้ามี LINE User ID",
    data: "invoiceId = 40",
    steps: ["เรียก notifyInvoiceIssued(40)"],
    expected: "ส่งถึงลูกค้า · หัวการ์ด ค่ามัดจำ · แถว เลขที่ / ใบเสนอราคา / ค่ามัดจำ / ครบกำหนด (ปี พ.ศ.) · ปุ่มเปิดแท็บใบแจ้งหนี้",
  }, async () => {
    await notifyInvoiceIssued(40);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.altText).toBe("ใบแจ้งหนี้ BN2026120001");
    expect(card.title).toBe("ร้านออกใบแจ้งหนี้ค่ามัดจำแล้ว กรุณาชำระเงิน");
    expect(card.rows).toEqual([
      ["เลขที่", "BN2026120001"],
      ["ใบเสนอราคา", "QT2026120001"],
      ["ค่ามัดจำ", "฿6,250.00"],
      ["ครบกำหนด", "29 ธ.ค. 2569"],
    ]);
    expect(card.buttonLabel).toBe("ดูใบแจ้งหนี้");
    expect(card.buttonUrl).toBe(`https://liff.line.me/${LIFF_ID}/documents?type=invoices`);
  });

  testCase(LINE, {
    no: "12",
    category: "Notification",
    scenario: "ไม่พบใบแจ้งหนี้ / ลูกค้าไม่มี LINE User ID → ไม่ส่งอะไร",
    prerequisites: "ไม่มีใบแจ้งหนี้ 99 · หรือลูกค้ายังไม่เคยเข้า LIFF",
    data: "invoiceId = 99 · line_user_id = null",
    steps: ["เรียก notifyInvoiceIssued กับทั้ง 2 กรณี"],
    expected: "ไม่เรียก LINE",
  }, async () => {
    findInvoice.mockResolvedValue(null);
    await notifyInvoiceIssued(99);
    findInvoice.mockResolvedValue({ ...INVOICE, quotation: { ...QUOTATION, price_estimate: { customer: { line_user_id: null } } } });
    await notifyInvoiceIssued(40);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 5: ได้รับชำระเงิน
// ============================================================
describe("แจ้งเตือนได้รับชำระเงิน", () => {
  // payment 12 จ่ายมัดจำผ่าน QR · 07:30 UTC = 14:30 เวลาไทย
  const PAYMENT = {
    amount: 6250,
    pay_method: "qr_code",
    paid_at: new Date("2026-12-31T07:30:00Z"),
    invoice: { ...INVOICE, invoice_id: 40 },
  };

  testCase(LINE, {
    no: "13",
    category: "Notification",
    scenario: "จ่ายมัดจำผ่าน QR → การ์ดบอกยอด ช่องทาง และเวลาไทย",
    prerequisites: "payment 12 ชำระแล้ว · ลูกค้ามี LINE User ID",
    data: "paymentId = 12",
    steps: ["เรียก notifyPaymentReceived(12)"],
    expected: "ส่งถึงลูกค้า · แถว ใบแจ้งหนี้ / ค่ามัดจำ / ช่องทาง / เวลา",
  }, async () => {
    findPayment.mockResolvedValue(PAYMENT);
    await notifyPaymentReceived(12);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.title).toBe("ได้รับชำระเงินแล้ว");
    expect(card.rows.slice(0, 3)).toEqual([
      ["ใบแจ้งหนี้", "BN2026120001"],
      ["ค่ามัดจำ", "฿6,250.00"],
      ["ช่องทาง", "QR พร้อมเพย์"],
    ]);
    expect(card.rows[3][1]).toContain("31 ธ.ค. 2569");
    expect(card.rows[3][1]).toContain("14:30");
  });

  testCase(LINE, {
    no: "14",
    category: "Notification",
    scenario: "จ่ายยอดคงเหลือเป็นเงินสด → ชื่อรายการและช่องทางถูก",
    prerequisites: "payment เงินสดของใบแจ้งหนี้ balance",
    data: "type = balance · pay_method = cash",
    steps: ["เรียก notifyPaymentReceived(12)"],
    expected: "ยอดคงเหลือ / เงินสด",
  }, async () => {
    findPayment.mockResolvedValue({ ...PAYMENT, pay_method: "cash", invoice: { ...PAYMENT.invoice, type: "balance" } });
    await notifyPaymentReceived(12);
    const card = sentCard();
    expect(card.altText).toBe("ร้านได้รับยอดคงเหลือแล้ว");
    expect(card.rows[1][0]).toBe("ยอดคงเหลือ");
    expect(card.rows[2]).toEqual(["ช่องทาง", "เงินสด"]);
  });

  testCase(LINE, {
    no: "15",
    category: "Notification",
    scenario: "ไม่พบ payment / ยังไม่จ่าย → ไม่ส่ง · LINE ล่ม → ไม่ error",
    prerequisites: "-",
    data: "null · paid_at = null · LINE ตอบไม่สำเร็จ",
    steps: ["เรียก notifyPaymentReceived ทั้ง 3 กรณี"],
    expected: "2 กรณีแรกไม่เรียก LINE · กรณีหลังไม่ throw",
  }, async () => {
    findPayment.mockResolvedValue(null);
    await notifyPaymentReceived(99);
    findPayment.mockResolvedValue({ ...PAYMENT, paid_at: null });
    await notifyPaymentReceived(12);
    expect(fetchMock).not.toHaveBeenCalled();

    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    findPayment.mockResolvedValue(PAYMENT);
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => "down" });
    await expect(notifyPaymentReceived(12)).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });
});

// ============================================================
// สถานะงาน
// ============================================================
describe("แจ้งเตือนสถานะงาน", () => {
  const JOB_CASES = [
    { status: "pending", text: "รอดำเนินการ" },
    { status: "in_progress", text: "กำลังดำเนินการ" },
    { status: "completed", text: "ดำเนินการเสร็จสิ้น" },
    { status: "closed", text: "ปิดงาน" },
  ];
  testCaseEach(LINE, JOB_CASES, {
    no: "16",
    category: "Notification",
    scenario: "งานแต่ละสถานะ → การ์ดบอกเลขงานและชื่อสถานะภาษาไทย",
    prerequisites: "งาน 21 · ลูกค้ามี LINE User ID",
    data: "pending, in_progress, completed, closed",
    steps: ["เรียก notifyJobStatus(21)"],
    expected: "ส่งถึงลูกค้า · แถว งาน / สถานะ · ไม่มีปุ่ม",
  }, async (jobCase) => {
    findJob.mockResolvedValue({ status: jobCase.status, quotation: QUOTATION });
    await notifyJobStatus(21);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.altText).toBe(`งาน #21: ${jobCase.text}`);
    expect(card.rows).toEqual([["งาน", "#21"], ["สถานะ", jobCase.text]]);
    expect(card.buttonUrl).toBeUndefined();
  });

  testCase(LINE, {
    no: "17",
    category: "Notification",
    scenario: "ไม่พบงาน → ไม่ส่ง",
    prerequisites: "-",
    data: "jobId = 99",
    steps: ["เรียก notifyJobStatus(99)"],
    expected: "ไม่เรียก LINE",
  }, async () => {
    findJob.mockResolvedValue(null);
    await notifyJobStatus(99);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// ใบกำกับภาษี / ใบเสร็จ
// ============================================================
describe("แจ้งเตือนใบกำกับภาษีและใบเสร็จ", () => {
  testCase(LINE, {
    no: "18",
    category: "Notification",
    scenario: "ออกเอกสารแล้ว → การ์ดเดียวบอกเลขทั้ง 2 ใบ · ไม่พบใบเสร็จ → ไม่ส่ง",
    prerequisites: "ลูกค้ามี LINE User ID",
    data: "มัดจำ 4,585 · TAX001 · RE001",
    steps: ["เรียกตอนไม่พบใบเสร็จ", "เรียกตอนพบใบเสร็จ"],
    expected: "ครั้งแรกไม่เรียก LINE · ครั้งหลังส่ง 1 การ์ด",
  }, async () => {
    findReceipt.mockResolvedValue(null);
    await notifyReceiptIssued(99);
    expect(fetchMock).not.toHaveBeenCalled();

    findReceipt.mockResolvedValue({
      flowaccount_serial: "RE001",
      payment: { amount: 4585, tax_invoice: { flowaccount_serial: "TAX001" }, invoice: { type: "deposit", quotation: QUOTATION } },
    });
    await notifyReceiptIssued(8);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const card = sentCard();
    expect(card.to).toBe(LINE_USER_ID);
    expect(card.rows).toEqual([["ใบกำกับภาษี", "TAX001"], ["ใบเสร็จ", "RE001"], ["ค่ามัดจำ", "฿4,585.00"]]);
    expect(card.buttonUrl).toContain("documents?type=receipts");
  });
});
