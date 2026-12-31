// ทดสอบ API แอดมินรับเงินสด
//   POST /api/admin/invoices/{id}/cash   app/api/admin/invoices/[id]/cash/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง Stripe / LINE จริง: จำลอง getSession, prisma, lib/stripe, lib/payments, lib/line
import { POST } from "@/app/api/admin/invoices/[id]/cash/route";
import { getSession } from "@/lib/admin-auth";
import { notifyJobStatus, notifyPaymentReceived } from "@/lib/line";
import { markPaid } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { cancelIntent } from "@/lib/stripe";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: { invoice: { findUnique: jest.fn() }, $transaction: jest.fn() },
}));
jest.mock("@/lib/stripe", () => ({ cancelIntent: jest.fn() }));
jest.mock("@/lib/payments", () => ({ markPaid: jest.fn() }));
jest.mock("@/lib/line", () => ({ notifyJobStatus: jest.fn(), notifyPaymentReceived: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findInvoice = prisma.invoice.findUnique as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const cancelIntentMock = cancelIntent as jest.Mock;
const markPaidMock = markPaid as jest.Mock;
const notifyMock = notifyPaymentReceived as jest.Mock;
const notifyJobMock = notifyJobStatus as jest.Mock;
const createPayment = jest.fn();
const lockInvoice = jest.fn();     // SELECT ... FOR UPDATE
const findPaidPayment = jest.fn(); // เช็กใหม่หลังได้ล็อก
const tx = { $queryRaw: lockInvoice, payment: { create: createPayment, findFirst: findPaidPayment } }; // prisma ใน transaction

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const INVOICE = { invoice_id: 5, status: "issued", type: "deposit", amount: 1855.4, payment: [] };

async function receiveCash(id: string) {
  // แถมยอดปลอมไปด้วย หลังบ้านต้องไม่สนใจ
  const request = new Request(`http://localhost/api/admin/invoices/${id}/cash`, { method: "POST", body: JSON.stringify({ amount: 1 }) });
  const response = await POST(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

// ต้องไม่บันทึกเงิน และไม่ส่ง LINE
function expectNothingSaved() {
  expect(createPayment).not.toHaveBeenCalled();
  expect(markPaidMock).not.toHaveBeenCalled();
  expect(notifyMock).not.toHaveBeenCalled();
  expect(notifyJobMock).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.resetAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2, role: "staff" });
  findInvoice.mockResolvedValue(INVOICE);
  cancelIntentMock.mockResolvedValue(true);
  findPaidPayment.mockResolvedValue(null); // ยังไม่มีใครรับเงิน
  createPayment.mockResolvedValue({ payment_id: 50 });
  markPaidMock.mockResolvedValue({ payment: { payment_id: 50 }, job: { job_id: 21 } }); // มัดจำ = ได้งานใหม่
  transaction.mockImplementation((run) => run(tx));
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const CASH = { code: "ADD-CASH", ref: "-", verified: true };

// ============================================================
// บล็อก 2: รับเงินสด
// ============================================================
describe("POST /api/admin/invoices/[id]/cash", () => {
  testCase(CASH, {
    no: "01", category: "Business Logic",
    scenario: "รับเงินสดสำเร็จ → บันทึกยอดจาก DB, ผู้รับเงิน แล้วแจ้ง LINE",
    prerequisites: "login admin_id 2, ใบ issued ยังไม่จ่าย ยอด 1,855.40", data: "id 5 (แถมยอดปลอม 1 บาท)",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "201, บันทึก 1,855.40 เงินสด, เรียก markPaid และแจ้ง LINE 1 ครั้ง",
  }, async () => {
    const { status, data } = await receiveCash("5");
    expect(status).toBe(201);
    expect(data).toEqual({ payment_id: 50 });
    expect(createPayment).toHaveBeenCalledWith({ data: { invoice_id: 5, admin_id: 2, amount: 1855.4, pay_method: "cash" } });
    expect(markPaidMock).toHaveBeenCalledWith(tx, 50);
    expect(cancelIntentMock).not.toHaveBeenCalled();
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledWith(50);
    expect(notifyJobMock.mock.calls).toEqual([[21]]);
  });

  testCase(CASH, {
    no: "12", category: "Notification",
    scenario: "รับเงินสดงวดคงเหลือ → แจ้งรับเงินอย่างเดียว",
    prerequisites: "ใบ balance, markPaid ไม่สร้างงาน", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "201 ไม่แจ้งสถานะงาน",
  }, async () => {
    markPaidMock.mockResolvedValue({ payment: { payment_id: 50 }, job: null });
    expect((await receiveCash("5")).status).toBe(201);
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(notifyJobMock).not.toHaveBeenCalled();
  });

  testCase(CASH, {
    no: "02", category: "Business Logic",
    scenario: "มี QR ค้าง → ปิดที่ Stripe ก่อน แล้วรับเงินสดได้ (ไม่แตะ QR ที่หมดอายุแล้ว)",
    prerequisites: "ใบมี payment expired 1 แถว และ pending 1 แถว", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "ยกเลิกเฉพาะ pi_open ก่อนบันทึก → 201",
  }, async () => {
    findInvoice.mockResolvedValue({ ...INVOICE, payment: [{ status: "expired", qr_ref: "pi_old" }, { status: "pending", qr_ref: "pi_open" }] });
    const { status } = await receiveCash("5");
    expect(status).toBe(201);
    expect(cancelIntentMock.mock.calls).toEqual([["pi_open"]]);
    expect(cancelIntentMock.mock.invocationCallOrder[0]).toBeLessThan(createPayment.mock.invocationCallOrder[0]);
  });

  testCase(CASH, {
    no: "03", category: "Business Logic",
    scenario: "ปิด QR ไม่ได้ (ลูกค้าอาจเพิ่งจ่าย) → ไม่รับเงินสด",
    prerequisites: "ใบมี QR pending, Stripe ยกเลิกไม่ได้", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "409 ไม่บันทึก ไม่แจ้ง LINE",
  }, async () => {
    findInvoice.mockResolvedValue({ ...INVOICE, payment: [{ status: "pending", qr_ref: "pi_open" }] });
    cancelIntentMock.mockResolvedValue(false);
    const { status, data } = await receiveCash("5");
    expect(status).toBe(409);
    expect(data.error).toContain("ลูกค้าอาจเพิ่งจ่ายผ่าน QR");
    expectNothingSaved();
  });

  testCase(CASH, {
    no: "04", category: "Business Logic",
    scenario: "ใบที่จ่ายแล้ว → รับซ้ำไม่ได้",
    prerequisites: "ใบมี payment paid", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "409 ใบนี้ชำระแล้ว",
  }, async () => {
    findInvoice.mockResolvedValue({ ...INVOICE, payment: [{ status: "paid", qr_ref: "pi_paid" }] });
    const { status, data } = await receiveCash("5");
    expect(status).toBe(409);
    expect(data.error).toBe("ใบนี้ชำระแล้ว");
    expectNothingSaved();
  });

  testCase(CASH, {
    no: "05", category: "Business Logic",
    scenario: "ใบที่ไม่ใช่ issued → รับเงินไม่ได้",
    prerequisites: "ใบสถานะ changes_requested", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "409",
  }, async () => {
    findInvoice.mockResolvedValue({ ...INVOICE, status: "changes_requested" });
    expect((await receiveCash("5")).status).toBe(409);
    expectNothingSaved();
  });

  testCase(CASH, {
    no: "06", category: "Authentication",
    scenario: "ไม่ได้ login → 401", prerequisites: "ไม่มี session", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "401 ไม่ค้น DB",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    expect((await receiveCash("5")).status).toBe(401);
    expect(findInvoice).not.toHaveBeenCalled();
    expectNothingSaved();
  });

  testCaseEach(CASH, ["abc", "-1", "1.5", "5 or 1=1"], {
    no: "07", category: "Validation",
    scenario: "id ผิดรูปแบบ → 404", prerequisites: "login", data: "abc, -1, 1.5, 5 or 1=1",
    steps: ["POST ด้วย id แต่ละค่า"], expected: "404 ไม่ค้น DB",
  }, async (id) => {
    expect((await receiveCash(id)).status).toBe(404);
    expect(findInvoice).not.toHaveBeenCalled();
  });

  testCase(CASH, {
    no: "08", category: "Validation",
    scenario: "ไม่มีใบนี้ → 404", prerequisites: "login", data: "id 999",
    steps: ["POST /api/admin/invoices/999/cash"], expected: "404",
  }, async () => {
    findInvoice.mockResolvedValue(null);
    expect((await receiveCash("999")).status).toBe(404);
    expectNothingSaved();
  });

  testCase(CASH, {
    no: "09", category: "Error Handling",
    scenario: "บันทึกไม่สำเร็จ → 500 และไม่แจ้ง LINE",
    prerequisites: "markPaid พังกลาง transaction", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "500 ไม่แจ้ง LINE ว่าได้รับเงิน",
  }, async () => {
    markPaidMock.mockRejectedValue(new Error("db down"));
    expect((await receiveCash("5")).status).toBe(500);
    expect(notifyMock).not.toHaveBeenCalled();
  });

  testCase(CASH, {
    no: "10", category: "Business Logic",
    scenario: "ระหว่างรอล็อก แอดมินอีกคนรับเงินไปแล้ว → ไม่บันทึกซ้ำ",
    prerequisites: "ตอนเช็กรอบแรกยังไม่จ่าย แต่หลังได้ล็อกเจอ payment paid", data: "id 5",
    steps: ["POST /api/admin/invoices/5/cash"], expected: "ล็อกก่อนเช็กใหม่ → 409 ใบนี้ชำระแล้ว ไม่แจ้ง LINE",
  }, async () => {
    findPaidPayment.mockResolvedValue({ payment_id: 49, status: "paid" });
    const { status, data } = await receiveCash("5");
    expect(status).toBe(409);
    expect(data.error).toBe("ใบนี้ชำระแล้ว");
    expect(findPaidPayment).toHaveBeenCalledWith({ where: { invoice_id: 5, status: "paid" } });
    expect(lockInvoice.mock.calls[0][0].join("?")).toContain("FOR UPDATE");
    expect(lockInvoice.mock.calls[0][1]).toBe(5);
    expect(lockInvoice.mock.invocationCallOrder[0]).toBeLessThan(findPaidPayment.mock.invocationCallOrder[0]);
    expectNothingSaved();
  });

  testCase(CASH, {
    no: "11", category: "Business Logic",
    scenario: "แอดมิน 2 คนกดพร้อมกัน → บันทึกเงินครั้งเดียว",
    prerequisites: "ใบยังไม่จ่าย, จำลองล็อกให้คนที่สองรอคนแรกจบ", data: "id 5 ยิง 2 ครั้งพร้อมกัน",
    steps: ["POST 2 ครั้งพร้อมกัน"], expected: "คนแรก 201 คนที่สอง 409, บันทึกและแจ้ง LINE 1 ครั้ง",
  }, async () => {
    let paid = false;                      // DB จำลอง: ใบนี้จ่ายหรือยัง
    let lastTransaction = Promise.resolve(); // transaction ล่าสุด คนถัดไปต้องรออันนี้จบ
    transaction.mockImplementation(async (run) => {
      let release = () => {};
      const previous = lastTransaction;
      lastTransaction = new Promise((resolve) => { release = resolve; });
      lockInvoice.mockImplementationOnce(() => previous);
      const result = await run(tx);
      release(); // จบ transaction = ปลดล็อก
      return result;
    });
    findPaidPayment.mockImplementation(async () => (paid ? { payment_id: 50 } : null));
    markPaidMock.mockImplementation(async () => { paid = true; return { payment: { payment_id: 50 }, job: { job_id: 21 } }; });

    const answers = await Promise.all([receiveCash("5"), receiveCash("5")]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    expect(createPayment).toHaveBeenCalledTimes(1);
    expect(notifyMock).toHaveBeenCalledTimes(1);
  });
});
