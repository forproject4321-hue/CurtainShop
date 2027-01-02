// ทดสอบ API ออกใบกำกับภาษีและใบเสร็จ
//   POST /api/admin/receipts   app/api/admin/receipts/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง FlowAccount / LINE จริง: จำลอง getSession, prisma, flowAccount, lib/line
import { POST } from "@/app/api/admin/receipts/route";
import { getSession } from "@/lib/admin-auth";
import { flowAccount } from "@/lib/flowaccount";
import { notifyReceiptIssued } from "@/lib/line";
import { prisma } from "@/lib/prisma";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { findUnique: jest.fn() },
    tax_invoice: { upsert: jest.fn() },
    receipt: { create: jest.fn() },
    job: { updateMany: jest.fn() },
  },
}));
jest.mock("@/lib/flowaccount", () => ({ flowAccount: jest.fn() }));
jest.mock("@/lib/line", () => ({ notifyReceiptIssued: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findPayment = prisma.payment.findUnique as jest.Mock;
const saveTaxInvoice = prisma.tax_invoice.upsert as jest.Mock;
const createReceipt = prisma.receipt.create as jest.Mock;
const closeJob = prisma.job.updateMany as jest.Mock;
const flowAccountMock = flowAccount as jest.Mock;
const notifyReceiptMock = notifyReceiptIssued as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const TAX_INVOICE = { tax_invoice_id: 7, flowaccount_record_id: BigInt(700), flowaccount_serial: "TAX001" };
const INVOICE = {
  type: "deposit",
  flowaccount_record_id: BigInt(500),
  flowaccount_serial: "BL001",
  quotation: {
    quotation_id: 30,
    flowaccount_serial: "QT001",
    total_amount: 9170,
    set_count: 1,
    details: { project_name: "บ้านสวน", customer: { name: "สมชาย ใจดี" } },
    quotation_item: [{ width: null, height: null, quantity: 1, room_name: null, product: { name: "ผ้าม่าน" } }],
  },
};
// จ่ายตอนตี 3 ของ 1 ม.ค. เวลาไทย (DB เก็บเป็น UTC = ยังเป็น 31 ธ.ค.)
const PAYMENT = {
  payment_id: 47, status: "paid", pay_method: "cash", amount: 4585, paid_at: new Date("2026-12-31T20:04:37Z"),
  invoice: INVOICE, tax_invoice: null, receipt: null,
};

const faOk = (recordId: number, documentSerial: string) => ({ status: 200, data: { status: true, data: { recordId, documentSerial } } });
const FA_FAIL = { status: 400, data: { status: false, code: 70002 } };
// คำตอบตอนดึงเอกสาร 1 ใบ
const faGet = (document: object) => ({ status: 200, data: { status: true, data: { list: [document] } } });
const STUCK = { recordId: 900, documentSerial: "RE-OLD", statusString: "awaiting", payments: { collected: "0" } };

// จำลอง FA: บัญชีธนาคาร + เอกสารที่ดึงได้ (taxDoc / receipt = null คือยังไม่เคยออก)
type FakeDoc = { statusString?: string; [key: string]: unknown } | null;
function fakeFa(taxDoc: FakeDoc, receipt: FakeDoc = null, invoiceStatus = "awaiting") {
  flowAccountMock.mockImplementation(async (method: string, path: string) => {
    if (path === "/bank-accounts") return { status: 200, data: { status: true, data: [{ bankAccountId: "516" }] } };
    if (path === "/billing-notes/500") {
      return faGet({ documentSerial: "BL001", statusString: invoiceStatus, referencedToMe: taxDoc === null ? [] : [{ documentId: "700", documentType: "7" }] });
    }
    if (path === "/tax-invoices/700") {
      return faGet({ recordId: 700, documentSerial: "TAX001", referencedToMe: receipt === null ? [] : [{ documentId: "900", documentType: "9" }], ...taxDoc });
    }
    if (path === "/receipts/900") return faGet(receipt ?? {});
    if (path === "/upgrade/tax-invoices") return faOk(700, "TAX001");
    if (path === "/upgrade/receipts/with-payment") return faOk(800, "RE001");
    return { status: 200, data: { status: true } };
  });
}
const calledPaths = () => flowAccountMock.mock.calls.map((call) => call[1]);
const sentTo = (path: string) => flowAccountMock.mock.calls.find((call) => call[1] === path)?.[2];

async function issue(body: unknown = { payment_id: 47 }) {
  const response = await POST(new Request("http://localhost/api/admin/receipts", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {}); // ไม่ให้ error จำลองรกหน้าจอ
  getSessionMock.mockResolvedValue({ admin_id: 2, role: "staff" });
  findPayment.mockResolvedValue(PAYMENT);
  process.env.FLOWACCOUNT_BANK_ACCOUNT_ID = "516";
  fakeFa(null);
  saveTaxInvoice.mockResolvedValue(TAX_INVOICE);
  createReceipt.mockResolvedValue({ receipt_id: 8 });
});

const RECEIPT = { code: "ADD-RECEIPT", ref: "-", verified: true };

// ============================================================
// บล็อก 2: ออกเอกสาร
// ============================================================
describe("POST /api/admin/receipts", () => {
  const BLOCKED_CASES = [
    { name: "ยังไม่ login", status: 401, payment: PAYMENT, session: null },
    { name: "ไม่พบรายการชำระ", status: 404, payment: null, session: { admin_id: 2 } },
    { name: "ยังไม่ได้จ่าย", status: 409, payment: { ...PAYMENT, status: "pending" }, session: { admin_id: 2 } },
    { name: "ออกใบเสร็จไปแล้ว", status: 409, payment: { ...PAYMENT, receipt: { receipt_id: 8 } }, session: { admin_id: 2 } },
    { name: "ใบแจ้งหนี้ไม่มีใน FA", status: 409, payment: { ...PAYMENT, invoice: { ...INVOICE, flowaccount_record_id: null } }, session: { admin_id: 2 } },
  ];
  testCaseEach(RECEIPT, BLOCKED_CASES, {
    no: "01",
    category: "Negative",
    scenario: "ออกเอกสารไม่ได้ → แจ้งเหตุผล และไม่ส่งอะไรไป FlowAccount",
    prerequisites: "-",
    data: "ไม่ login · ไม่พบ · ยังไม่จ่าย · ออกแล้ว · ไม่มีใน FA",
    steps: ["ยิง POST ทีละกรณี"],
    expected: "401 / 404 / 409 · ไม่เรียก FlowAccount",
  }, async (blocked) => {
    getSessionMock.mockResolvedValue(blocked.session);
    findPayment.mockResolvedValue(blocked.payment);
    const result = await issue();
    expect(result.status).toBe(blocked.status);
    expect(result.data.error).toBeTruthy();
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(RECEIPT, {
    no: "02",
    category: "Positive",
    scenario: "จ่ายเงินสดแล้ว → ออกใบกำกับภาษี แล้วออกใบเสร็จต่อจากใบกำกับภาษี",
    prerequisites: "จ่ายแล้ว ยังไม่มีเอกสาร",
    data: "มัดจำ 4,585 จ่ายตี 3 วันที่ 1 ม.ค. เวลาไทย",
    steps: ["ยิง POST"],
    expected: "ส่ง FA 2 ใบตามลำดับ · วันที่ 2027-01-01 · บันทึกครบ · แจ้ง LINE 1 การ์ด",
  }, async () => {
    expect((await issue()).status).toBe(200);

    expect(calledPaths()).toEqual(["/billing-notes/500", "/upgrade/tax-invoices", "/upgrade/receipts/with-payment"]);
    const tax = sentTo("/upgrade/tax-invoices");
    expect(tax).toMatchObject({ publishedOn: "2027-01-01", grandTotal: 4585, documentReference: [{ recordId: 500, referenceDocumentType: 5 }] });
    expect(tax.remarks).toContain("แบ่งชำระงวดที่ 1 (มัดจำ)");
    const sentReceipt = sentTo("/upgrade/receipts/with-payment");
    expect(sentReceipt).toMatchObject({
      publishedOn: "2027-01-01", paymentDate: "2027-01-01", collected: 4585, paymentMethod: 1,
      documentPaymentStructureType: "SimpleDocumentWithPaymentReceivingCash",
      documentReference: [{ recordId: 700, referenceDocumentSerial: "TAX001", referenceDocumentType: 7 }],
    });
    expect(sentReceipt.bankAccountId).toBeUndefined();
    expect(saveTaxInvoice.mock.calls[0][0].create).toMatchObject({ payment_id: 47, flowaccount_serial: "TAX001" });
    expect(createReceipt.mock.calls[0][0].data).toMatchObject({ payment_id: 47, flowaccount_serial: "RE001" });
    expect(notifyReceiptMock).toHaveBeenCalledWith(8);
  });

  testCase(RECEIPT, {
    no: "03",
    category: "Positive",
    scenario: "จ่ายด้วย QR → ใบเสร็จเป็นแบบโอนเงิน",
    prerequisites: "-",
    data: "pay_method = qr_code",
    steps: ["ยิง POST"],
    expected: "paymentMethod = 5",
  }, async () => {
    findPayment.mockResolvedValue({ ...PAYMENT, pay_method: "qr_code" });
    await issue();
    expect(sentTo("/upgrade/receipts/with-payment")).toMatchObject({ paymentMethod: 5, bankAccountId: 516 });
  });

  testCase(RECEIPT, {
    no: "10",
    category: "Negative",
    scenario: "จ่ายด้วย QR แต่บัญชีธนาคารไม่มีใน FA แล้ว → หยุดก่อนออกเอกสาร",
    prerequisites: "-",
    data: "ตั้งค่า 999 · FA มี 516",
    steps: ["ยิง POST"],
    expected: "409 บอกเรื่องบัญชีธนาคาร · ไม่ออกเอกสารใดเลย",
  }, async () => {
    process.env.FLOWACCOUNT_BANK_ACCOUNT_ID = "999";
    findPayment.mockResolvedValue({ ...PAYMENT, pay_method: "qr_code" });
    const result = await issue();
    expect(result.status).toBe(409);
    expect(result.data.error).toContain("บัญชีธนาคาร");
    expect(calledPaths()).toEqual(["/bank-accounts"]);
  });

  testCase(RECEIPT, {
    no: "11",
    category: "Negative",
    scenario: "ร้านยกเลิกใบกำกับภาษีใน FA → หยุด บอกร้านว่าต้องทำอะไร",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "สถานะ 7 (ยกเลิก)",
    steps: ["ยิง POST"],
    expected: "502 บอกเลขใบ · ไม่ออกใบเสร็จ",
  }, async () => {
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    flowAccountMock.mockResolvedValue(faGet({ documentSerial: "TAX001", status: "7" }));
    const cancelled = await issue();
    expect(cancelled.status).toBe(502);
    expect(cancelled.data.error).toContain('ใบกำกับภาษี TAX001 ถูกยกเลิกอยู่ ถ้ายกเลิกผิด ให้เปลี่ยนสถานะเป็น "รอดำเนินการ"');

    expect(calledPaths()).toEqual(["/tax-invoices/700", "/tax-invoices/700"]); // ไม่ออกใบเสร็จ
  });

  testCase(RECEIPT, {
    no: "04",
    category: "Negative",
    scenario: "ใบกำกับภาษีไม่ผ่าน → หยุด ไม่ออกใบเสร็จ",
    prerequisites: "-",
    data: "FA ตอบไม่สำเร็จ",
    steps: ["ยิง POST"],
    expected: "502 · ไม่บันทึก ไม่แจ้ง LINE",
  }, async () => {
    flowAccountMock.mockResolvedValue(FA_FAIL);
    const result = await issue();
    expect(result.status).toBe(502);
    expect(result.data.error).toContain("ตรวจว่าใบแจ้งหนี้ BL001");
    expect(result.data.error).toContain("(รหัส 70002)");
    expect(flowAccountMock).toHaveBeenCalledTimes(1);
    expect(saveTaxInvoice).not.toHaveBeenCalled();
    expect(notifyReceiptMock).not.toHaveBeenCalled();
  });

  testCase(RECEIPT, {
    no: "05",
    category: "Negative",
    scenario: "ใบเสร็จพัง แล้วกดใหม่ → ออกเฉพาะใบเสร็จ ไม่ออกใบกำกับภาษีซ้ำ",
    prerequisites: "-",
    data: "ครั้งแรก FA ล่มตอนใบเสร็จ",
    steps: ["ยิง POST ครั้งแรก", "ยิง POST อีกครั้ง"],
    expected: "ครั้งแรก 502 แต่เก็บใบกำกับภาษีไว้ · ครั้งสองเรียก FA แค่ใบเสร็จ",
  }, async () => {
    flowAccountMock
      .mockResolvedValueOnce(faGet({ documentSerial: "BL001", statusString: "awaiting" }))
      .mockResolvedValueOnce(faOk(700, "TAX001"))
      .mockRejectedValueOnce(new Error("เน็ตหลุด"));
    expect((await issue()).status).toBe(502);
    expect(saveTaxInvoice).toHaveBeenCalledTimes(1);
    expect(createReceipt).not.toHaveBeenCalled();
    expect(notifyReceiptMock).not.toHaveBeenCalled();

    flowAccountMock.mockClear();
    fakeFa({ statusString: "awaiting" });
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    expect((await issue()).status).toBe(200);
    expect(calledPaths()).toEqual(["/tax-invoices/700", "/tax-invoices/700", "/upgrade/receipts/with-payment"]);
    expect(saveTaxInvoice).toHaveBeenCalledTimes(1);
    expect(notifyReceiptMock).toHaveBeenCalledTimes(1);
  });

  testCase(RECEIPT, {
    no: "06",
    category: "Negative",
    scenario: "ใบเสร็จค้างใน FA (สร้างแล้วแต่ยังไม่รับเงิน) → รับเงินที่ใบเดิม ไม่ออกใบใหม่",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "RE-OLD ยังไม่รับเงิน",
    steps: ["ยิง POST"],
    expected: "เรียกรับเงินที่ใบเดิม · บันทึกเลข RE-OLD",
  }, async () => {
    fakeFa({ statusString: "invoiceReceived" }, STUCK);
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    expect((await issue()).status).toBe(200);
    expect(calledPaths()).toEqual(["/tax-invoices/700", "/tax-invoices/700", "/receipts/900", "/receipts/900/payment"]);
    expect(sentTo("/receipts/900/payment")).toMatchObject({ paymentStructureType: "PaymentReceivingCash", paymentMethod: 1, paymentDate: "2027-01-01", collected: 4585 });
    expect(createReceipt.mock.calls[0][0].data.flowaccount_serial).toBe("RE-OLD");
  });

  testCase(RECEIPT, {
    no: "07",
    category: "Negative",
    scenario: "ใบเสร็จใน FA รับเงินครบแล้ว แต่เราไม่ได้บันทึก → บันทึกใบเดิม ไม่รับเงินซ้ำ",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "RE-OLD รับเงินแล้ว 4,585",
    steps: ["ยิง POST"],
    expected: "ไม่เรียกรับเงิน · ไม่ออกใบใหม่",
  }, async () => {
    fakeFa({ statusString: "invoiceReceived" }, { ...STUCK, statusString: "paid", payments: { collected: "4585" } });
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    expect((await issue()).status).toBe(200);
    expect(calledPaths()).toEqual(["/tax-invoices/700", "/tax-invoices/700", "/receipts/900"]);
    expect(createReceipt.mock.calls[0][0].data.flowaccount_serial).toBe("RE-OLD");
  });

  testCase(RECEIPT, {
    no: "08",
    category: "Negative",
    scenario: "มีคนลบใบเสร็จใน FA แล้วใบกำกับภาษียังล็อก → ปลดล็อกก่อน แล้วออกใบใหม่",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "สถานะ invoiceReceived ไม่มีใบเสร็จ",
    steps: ["ยิง POST"],
    expected: "รีเซ็ตเป็น awaiting แล้วออกใบเสร็จ",
  }, async () => {
    fakeFa({ statusString: "invoiceReceived" });
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    expect((await issue()).status).toBe(200);
    expect(calledPaths()).toEqual(["/tax-invoices/700", "/tax-invoices/700", "/tax-invoices/700/status/awaiting", "/upgrade/receipts/with-payment"]);
  });

  testCase(RECEIPT, {
    no: "09",
    category: "Negative",
    scenario: "ติดต่อ FA ไม่ได้ตอนตรวจใบค้าง → หยุด ไม่ออกใบใหม่",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "เน็ตหลุด",
    steps: ["ยิง POST"],
    expected: "502 บอกให้กดใหม่ภายหลัง · เรียก FA ครั้งเดียว",
  }, async () => {
    flowAccountMock.mockRejectedValue(new Error("เน็ตหลุด"));
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    const result = await issue();
    expect(result.status).toBe(502);
    expect(result.data.error).toContain("ติดต่อ FlowAccount ไม่ได้");
    expect(flowAccountMock).toHaveBeenCalledTimes(1);
    expect(createReceipt).not.toHaveBeenCalled();
  });

  testCase(RECEIPT, {
    no: "12",
    category: "Negative",
    scenario: "ร้านลบใบกำกับภาษีใน FA → ปลดล็อกใบแจ้งหนี้ แล้วออกใหม่ทั้ง 2 ใบ",
    prerequisites: "DB ยังเก็บเลขใบเก่า 650",
    data: "ใบเก่า isDelete · ใบแจ้งหนี้ล็อกอยู่",
    steps: ["ยิง POST"],
    expected: "แถวเดิมใน DB เปลี่ยนเป็นเลขใบใหม่ · ออกใบเสร็จสำเร็จ",
  }, async () => {
    fakeFa(null, null, "approvedAndProcessed");
    const answer = flowAccountMock.getMockImplementation();
    flowAccountMock.mockImplementation(async (method: string, path: string, body: unknown) =>
      path === "/tax-invoices/650" ? faGet({ isDelete: true }) : answer?.(method, path, body));
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: { ...TAX_INVOICE, flowaccount_record_id: BigInt(650) } });
    expect((await issue()).status).toBe(200);
    expect(calledPaths().slice(0, 4)).toEqual(["/tax-invoices/650", "/billing-notes/500", "/billing-notes/500/status/awaiting", "/upgrade/tax-invoices"]);
    expect(saveTaxInvoice.mock.calls[0][0].update).toMatchObject({ flowaccount_record_id: BigInt(700), flowaccount_serial: "TAX001" });
    expect(calledPaths()).toContain("/upgrade/receipts/with-payment");
  });

  testCase(RECEIPT, {
    no: "13",
    category: "Negative",
    scenario: "FA มีใบกำกับภาษีแล้วแต่เราไม่ได้บันทึก (เน็ตหลุด) → ใช้ใบเดิม ไม่ออกซ้ำ",
    prerequisites: "DB ยังไม่มีใบกำกับภาษี",
    data: "TAX001 มีอยู่ใน FA",
    steps: ["ยิง POST"],
    expected: "ไม่เรียกออกใบกำกับภาษี · บันทึก TAX001",
  }, async () => {
    fakeFa({ statusString: "awaiting" }, null, "approvedAndProcessed");
    expect((await issue()).status).toBe(200);
    expect(calledPaths()).not.toContain("/upgrade/tax-invoices");
    expect(saveTaxInvoice.mock.calls[0][0].create).toMatchObject({ flowaccount_serial: "TAX001" });
  });

  testCase(RECEIPT, {
    no: "14",
    category: "Positive",
    scenario: "งวดคงเหลือ → เอกสารเขียนว่างวดที่ 2",
    prerequisites: "-",
    data: "type = balance",
    steps: ["ยิง POST"],
    expected: "ชื่อรายการและหมายเหตุเป็นงวดคงเหลือทั้ง 2 ใบ",
  }, async () => {
    findPayment.mockResolvedValue({ ...PAYMENT, invoice: { ...INVOICE, type: "balance" } });
    expect((await issue()).status).toBe(200);
    for (const path of ["/upgrade/tax-invoices", "/upgrade/receipts/with-payment"]) {
      expect(sentTo(path).items[0].name).toBe("ค่างวดคงเหลือ ใบเสนอราคา QT001");
      expect(sentTo(path).remarks).toContain("งวดที่ 2 (คงเหลือ)");
    }
  });

  testCase(RECEIPT, {
    no: "15",
    category: "Negative",
    scenario: "ใบเสร็จเก่าใน FA ถูกยกเลิก → ไม่ใช้ใบนั้น ออกใบใหม่",
    prerequisites: "มีใบกำกับภาษีแล้ว",
    data: "RE-OLD สถานะ 7 (ยกเลิก)",
    steps: ["ยิง POST"],
    expected: "ออก RE001",
  }, async () => {
    fakeFa({ statusString: "invoiceReceived" }, { ...STUCK, status: "7" });
    findPayment.mockResolvedValue({ ...PAYMENT, tax_invoice: TAX_INVOICE });
    expect((await issue()).status).toBe(200);
    expect(createReceipt.mock.calls[0][0].data.flowaccount_serial).toBe("RE001");
  });

  const INVOICE_GONE_CASES = [
    { name: "ถูกลบ", document: { isDelete: true }, text: "ใบแจ้งหนี้ BL001 ถูกลบ" },
    { name: "ถูกยกเลิก", document: { status: "7" }, text: "ใบแจ้งหนี้ BL001 ถูกยกเลิกอยู่" },
  ];
  testCaseEach(RECEIPT, INVOICE_GONE_CASES, {
    no: "16",
    category: "Negative",
    scenario: "ใบแจ้งหนี้ใน FA ใช้ไม่ได้แล้ว → หยุด บอกเหตุผล ไม่ออกเอกสาร",
    prerequisites: "ยังไม่เคยออกใบกำกับภาษี",
    data: "ถูกลบ · ถูกยกเลิก",
    steps: ["ยิง POST ทีละกรณี"],
    expected: "502 บอกเลขใบแจ้งหนี้",
  }, async (gone) => {
    flowAccountMock.mockResolvedValue(faGet({ documentSerial: "BL001", ...gone.document }));
    const result = await issue();
    expect(result.status).toBe(502);
    expect(result.data.error).toContain(gone.text);
    expect(calledPaths()).toEqual(["/billing-notes/500"]);
  });

  const BAD_BODY_CASES = [{ name: "ไม่มี payment_id", body: {} }, { name: "ไม่ใช่ตัวเลข", body: { payment_id: "abc" } }, { name: "ทศนิยม", body: { payment_id: 1.5 } }, { name: "null", body: null }];
  testCaseEach(RECEIPT, BAD_BODY_CASES, {
    no: "17",
    category: "Validation",
    scenario: "payment_id ผิดรูปแบบ → 404 ไม่ค้น DB",
    prerequisites: "-",
    data: "ว่าง · abc · 1.5 · null",
    steps: ["ยิง POST ทีละกรณี"],
    expected: "404",
  }, async (bad) => {
    expect((await issue(bad.body)).status).toBe(404);
    expect(findPayment).not.toHaveBeenCalled();
  });

  testCase(RECEIPT, {
    no: "18",
    category: "Negative",
    scenario: "จ่ายด้วย QR แต่ติดต่อ FA ไม่ได้ตอนเช็กบัญชี → หยุดก่อนออกเอกสาร",
    prerequisites: "-",
    data: "เน็ตหลุด",
    steps: ["ยิง POST"],
    expected: "502 ไม่ออกเอกสาร",
  }, async () => {
    flowAccountMock.mockRejectedValue(new Error("เน็ตหลุด"));
    findPayment.mockResolvedValue({ ...PAYMENT, pay_method: "qr_code" });
    const result = await issue();
    expect(result.status).toBe(502);
    expect(result.data.error).toContain("ติดต่อ FlowAccount ไม่ได้");
    expect(calledPaths()).toEqual(["/bank-accounts"]);
  });

  testCase(RECEIPT, {
    no: "19",
    category: "Positive",
    scenario: "ออกใบเสร็จงวดคงเหลือ → ปิดงานของใบเสนอราคานั้น",
    prerequisites: "งานเสร็จสิ้นแล้ว",
    data: "invoice.type = balance",
    steps: ["ยิง POST"],
    expected: "งาน completed → closed · เอกสารเขียนงวดที่ 2",
  }, async () => {
    findPayment.mockResolvedValue({ ...PAYMENT, invoice: { ...INVOICE, type: "balance" } });
    expect((await issue()).status).toBe(200);
    expect(closeJob.mock.calls).toEqual([[{ where: { quotation_id: 30, status: "completed" }, data: { status: "closed" } }]]);
    expect(sentTo("/upgrade/tax-invoices").remarks).toContain("งวดที่ 2 (คงเหลือ)");
  });

  testCase(RECEIPT, {
    no: "20",
    category: "Negative",
    scenario: "ใบเสร็จมัดจำ หรือใบเสร็จคงเหลือออกไม่ผ่าน → ไม่ปิดงาน",
    prerequisites: "-",
    data: "deposit สำเร็จ · balance ที่ FA ไม่รับ",
    steps: ["ยิง POST ทีละกรณี"],
    expected: "ไม่แตะตาราง job",
  }, async () => {
    expect((await issue()).status).toBe(200);
    flowAccountMock.mockResolvedValue(FA_FAIL);
    findPayment.mockResolvedValue({ ...PAYMENT, invoice: { ...INVOICE, type: "balance" } });
    expect((await issue()).status).toBe(502);
    expect(closeJob).not.toHaveBeenCalled();
  });
});
