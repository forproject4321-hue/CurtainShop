// ทดสอบ API ชำระเงินฝั่งลูกค้า (LIFF)
//   POST /api/liff/payments   ขอ QR พร้อมเพย์   app/api/liff/payments/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง Stripe จริง: จำลอง currentCustomer, customerInvoice, prisma, lib/stripe
import { POST } from "@/app/api/liff/payments/route";
import { currentCustomer } from "@/lib/liff-auth";
import { customerInvoice } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { cancelIntent, createPromptPay } from "@/lib/stripe";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/liff-auth", () => ({
  ...jest.requireActual("@/lib/liff-auth"),
  currentCustomer: jest.fn(),
}));
jest.mock("@/lib/customer-data", () => ({ customerInvoice: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: { payment: { findMany: jest.fn(), updateMany: jest.fn(), create: jest.fn() } },
}));
jest.mock("@/lib/stripe", () => ({
  cancelIntent: jest.fn(),
  createPromptPay: jest.fn(),
  expiresAt: () => new Date("2026-12-31T10:10:00.000Z"),
}));

const currentCustomerMock = currentCustomer as jest.Mock;
const customerInvoiceMock = customerInvoice as jest.Mock;
const findPayments = prisma.payment.findMany as jest.Mock;
const updatePayments = prisma.payment.updateMany as jest.Mock;
const createPayment = prisma.payment.create as jest.Mock;
const cancelIntentMock = cancelIntent as jest.Mock;
const createPromptPayMock = createPromptPay as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const CUSTOMER = { customer_id: 1, email: "test@example.com" };
const INVOICE = { invoice_id: 5, status: "issued", type: "deposit", amount: 1825, is_paid: false };
const OLD_QR = { payment_id: 11, qr_ref: "pi_old" };

async function requestQr(body: unknown) {
  const request = new Request("http://localhost/api/liff/payments", { method: "POST", body: JSON.stringify(body) });
  const response = await POST(request);
  return { status: response.status, data: await response.json() };
}

// ต้องไม่มี QR ใหม่ ทั้งที่ Stripe และใน DB
function expectNoNewQr() {
  expect(createPromptPayMock).not.toHaveBeenCalled();
  expect(createPayment).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.resetAllMocks();
  currentCustomerMock.mockResolvedValue(CUSTOMER);
  customerInvoiceMock.mockResolvedValue(INVOICE);
  findPayments.mockResolvedValue([]);
  cancelIntentMock.mockResolvedValue(true);
  createPromptPayMock.mockResolvedValue({ id: "pi_new", qr_image: "https://qr.example/new.svg" });
  createPayment.mockResolvedValue({ payment_id: 12 });
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const QR = { code: "ADD-QR", ref: "-", verified: true };

// ============================================================
// บล็อก 2: ขอ QR
// ============================================================
describe("POST /api/liff/payments", () => {
  testCase(QR, {
    no: "01",
    category: "Business Logic",
    scenario: "ขอ QR สำเร็จ → บันทึกรหัส Stripe และส่งรูป QR กลับ",
    prerequisites: "login LINE, ใบแจ้งหนี้ issued ยังไม่จ่าย",
    data: "invoice_id 5 ยอด 1,825",
    steps: ["POST ขอ QR", "ตรวจสิ่งที่บันทึกและคำตอบ"],
    expected: "201, qr_ref = pi_new",
  }, async () => {
    const { status, data } = await requestQr({ invoice_id: 5 });
    expect(status).toBe(201);
    expect(data).toEqual({ payment_id: 12, amount: 1825, qr_image: "https://qr.example/new.svg", expires_at: "2026-12-31T10:10:00.000Z" });
    expect(customerInvoiceMock).toHaveBeenCalledWith(1, 5); // หาเฉพาะใบของลูกค้าคนนี้
    expect(createPayment).toHaveBeenCalledWith({ data: { invoice_id: 5, amount: 1825, qr_ref: "pi_new", pay_method: "qr_code" } });
  });

  testCase(QR, {
    no: "02",
    category: "Security",
    scenario: "หน้าเว็บส่งยอดปลอมมา → ใช้ยอดจาก DB",
    prerequisites: "ใบแจ้งหนี้ยอด 1,825",
    data: "invoice_id 5, amount 1",
    steps: ["POST พร้อม amount 1", "ตรวจยอดที่ส่งให้ Stripe"],
    expected: "ยอด 1,825",
  }, async () => {
    await requestQr({ invoice_id: 5, amount: 1 });
    expect(createPromptPayMock).toHaveBeenCalledWith(1825, { invoice_id: "5" }, "test@example.com");
  });

  testCase(QR, {
    no: "03",
    category: "Authentication",
    scenario: "ไม่ได้ login LINE → ขอ QR ไม่ได้",
    prerequisites: "ไม่มี token",
    data: "invoice_id 5",
    steps: ["POST ขอ QR"],
    expected: "401",
  }, async () => {
    currentCustomerMock.mockResolvedValue(null);
    expect((await requestQr({ invoice_id: 5 })).status).toBe(401);
    expectNoNewQr();
  });

  testCaseEach(QR, [{}, { invoice_id: "abc" }, { invoice_id: -1 }, null], {
    no: "04",
    category: "Validation",
    scenario: "invoice_id ผิดรูปแบบ",
    prerequisites: "login LINE",
    data: "ไม่ส่ง, abc, -1, null",
    steps: ["POST ขอ QR"],
    expected: "400",
  }, async (body) => {
    expect((await requestQr(body)).status).toBe(400);
    expectNoNewQr();
  });

  const blocked = [
    { name: "ไม่มีใบ / เป็นของคนอื่น", invoice: null, status: 404 },
    { name: "จ่ายแล้ว", invoice: { ...INVOICE, is_paid: true }, status: 409 },
    { name: "รอร้านแก้ไข", invoice: { ...INVOICE, status: "changes_requested" }, status: 409 },
    { name: "ยกเลิกแล้ว", invoice: { ...INVOICE, status: "cancelled" }, status: 409 },
  ];
  testCaseEach(QR, blocked, {
    no: "05",
    category: "Business Logic",
    scenario: "ใบที่จ่ายไม่ได้ → ไม่สร้าง QR",
    prerequisites: "login LINE",
    data: "ไม่มีใบ, จ่ายแล้ว, changes_requested, cancelled",
    steps: ["POST ขอ QR"],
    expected: "404 / 409 และไม่เรียก Stripe",
  }, async (blockedCase) => {
    customerInvoiceMock.mockResolvedValue(blockedCase.invoice);
    expect((await requestQr({ invoice_id: 5 })).status).toBe(blockedCase.status);
    expectNoNewQr();
  });

  testCase(QR, {
    no: "06",
    category: "Validation",
    scenario: "ลูกค้ายังไม่กรอกอีเมล",
    prerequisites: "email = null",
    data: "invoice_id 5",
    steps: ["POST ขอ QR"],
    expected: "400 และไม่เรียก Stripe",
  }, async () => {
    currentCustomerMock.mockResolvedValue({ ...CUSTOMER, email: null });
    expect((await requestQr({ invoice_id: 5 })).status).toBe(400);
    expectNoNewQr();
  });

  testCase(QR, {
    no: "07",
    category: "Business Logic",
    scenario: "มี QR เดิมค้าง → ปิดอันเก่าก่อนสร้างอันใหม่",
    prerequisites: "payment 11 pending",
    data: "invoice_id 5",
    steps: ["POST ขอ QR", "ตรวจลำดับ"],
    expected: "ยกเลิก pi_old, แถว 11 = expired แล้วจึงสร้างใหม่",
  }, async () => {
    findPayments.mockResolvedValue([OLD_QR]);
    expect((await requestQr({ invoice_id: 5 })).status).toBe(201);
    expect(cancelIntentMock).toHaveBeenCalledWith("pi_old");
    expect(updatePayments).toHaveBeenCalledWith({ where: { payment_id: 11, status: "pending" }, data: { status: "expired" } });
    expect(cancelIntentMock.mock.invocationCallOrder[0]).toBeLessThan(updatePayments.mock.invocationCallOrder[0]);
    expect(updatePayments.mock.invocationCallOrder[0]).toBeLessThan(createPromptPayMock.mock.invocationCallOrder[0]);
  });

  testCase(QR, {
    no: "08",
    category: "Business Logic",
    scenario: "ยกเลิก QR เดิมไม่ได้ (อาจจ่ายไปแล้ว) → ไม่ออก QR ใหม่",
    prerequisites: "payment 11 pending, cancelIntent คืน false",
    data: "invoice_id 5",
    steps: ["POST ขอ QR"],
    expected: "409 แถวเดิมยัง pending ไม่มี QR ใหม่",
  }, async () => {
    findPayments.mockResolvedValue([OLD_QR]);
    cancelIntentMock.mockResolvedValue(false);
    expect((await requestQr({ invoice_id: 5 })).status).toBe(409);
    expect(updatePayments).not.toHaveBeenCalled();
    expectNoNewQr();
  });

  testCase(QR, {
    no: "09",
    category: "Reliability",
    scenario: "Stripe ล่ม → ไม่บันทึก payment",
    prerequisites: "createPromptPay error",
    data: "invoice_id 5",
    steps: ["POST ขอ QR"],
    expected: "502 ไม่มีแถวใหม่",
  }, async () => {
    createPromptPayMock.mockRejectedValue(new Error("stripe down"));
    expect((await requestQr({ invoice_id: 5 })).status).toBe(502);
    expect(createPayment).not.toHaveBeenCalled();
  });
});
