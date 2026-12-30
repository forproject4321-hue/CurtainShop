// ทดสอบ API ถามสถานะการชำระ (polling)
//   GET /api/liff/payments/{id}   app/api/liff/payments/[id]/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง Stripe จริง: จำลอง currentCustomer, customerPayment, prisma, lib/stripe
import { GET } from "@/app/api/liff/payments/[id]/route";
import { currentCustomer } from "@/lib/liff-auth";
import { customerPayment } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { cancelIntent, expiresAt, getIntent } from "@/lib/stripe";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/liff-auth", () => ({
  ...jest.requireActual("@/lib/liff-auth"),
  currentCustomer: jest.fn(),
}));
jest.mock("@/lib/customer-data", () => ({ customerPayment: jest.fn() }));
jest.mock("@/lib/prisma", () => ({ prisma: { payment: { updateMany: jest.fn() } } }));
jest.mock("@/lib/stripe", () => ({ cancelIntent: jest.fn(), expiresAt: jest.fn(), getIntent: jest.fn() }));

const currentCustomerMock = currentCustomer as jest.Mock;
const customerPaymentMock = customerPayment as jest.Mock;
const updatePayments = prisma.payment.updateMany as jest.Mock;
const cancelIntentMock = cancelIntent as jest.Mock;
const expiresAtMock = expiresAt as jest.Mock;
const getIntentMock = getIntent as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const PAYMENT = { payment_id: 12, qr_ref: "pi_AAA", amount: 1825, status: "pending" };
const ONE_MINUTE_MS = 60 * 1000;

async function askStatus(id: string) {
  const request = new Request(`http://localhost/api/liff/payments/${id}`);
  const response = await GET(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.resetAllMocks();
  currentCustomerMock.mockResolvedValue({ customer_id: 1 });
  customerPaymentMock.mockResolvedValue(PAYMENT);
  getIntentMock.mockResolvedValue({ id: "pi_AAA", qr_image: "https://qr.example/a.svg" });
  expiresAtMock.mockReturnValue(new Date(Date.now() + ONE_MINUTE_MS)); // ยังไม่หมดเวลา
  cancelIntentMock.mockResolvedValue(true);
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const POLL = { code: "ADD-POLL", ref: "-", verified: true };

// ============================================================
// บล็อก 2: ถามสถานะ
// ============================================================
describe("GET /api/liff/payments/{id}", () => {
  testCase(POLL, {
    no: "01",
    category: "Business Logic",
    scenario: "ยังรอจ่ายและยังไม่หมดเวลา → ส่งรูป QR กลับไปด้วย",
    prerequisites: "payment 12 pending",
    data: "id 12",
    steps: ["GET สถานะ"],
    expected: "200 pending + qr_image ไม่ยกเลิก QR",
  }, async () => {
    const { status, data } = await askStatus("12");
    expect(status).toBe(200);
    expect(data).toMatchObject({ payment_id: 12, amount: 1825, status: "pending", qr_image: "https://qr.example/a.svg" });
    expect(data.expires_at).toBeDefined();
    expect(customerPaymentMock).toHaveBeenCalledWith(1, 12); // เฉพาะของลูกค้าคนนี้
    expect(getIntentMock).toHaveBeenCalledWith("pi_AAA");
    expect(cancelIntentMock).not.toHaveBeenCalled();
  });

  testCaseEach(POLL, ["paid", "expired"], {
    no: "02",
    category: "Business Logic",
    scenario: "จ่ายแล้ว / หมดอายุแล้ว → ตอบสถานะเลย ไม่ถาม Stripe",
    prerequisites: "payment 12",
    data: "paid, expired",
    steps: ["GET สถานะ"],
    expected: "200 สถานะตรงกับ DB",
  }, async (paymentStatus) => {
    customerPaymentMock.mockResolvedValue({ ...PAYMENT, status: paymentStatus });
    const { data } = await askStatus("12");
    expect(data).toEqual({ payment_id: 12, amount: 1825, status: paymentStatus });
    expect(getIntentMock).not.toHaveBeenCalled();
  });

  testCase(POLL, {
    no: "03",
    category: "Business Logic",
    scenario: "เกินเวลา → ปิดที่ Stripe ก่อน แล้วเปลี่ยนเป็น expired",
    prerequisites: "payment 12 pending เกินเวลาแล้ว",
    data: "id 12",
    steps: ["GET สถานะ", "ตรวจลำดับ"],
    expected: "200 expired",
  }, async () => {
    expiresAtMock.mockReturnValue(new Date(Date.now() - ONE_MINUTE_MS));
    const { data } = await askStatus("12");
    expect(data.status).toBe("expired");
    expect(cancelIntentMock).toHaveBeenCalledWith("pi_AAA");
    expect(updatePayments).toHaveBeenCalledWith({ where: { payment_id: 12, status: "pending" }, data: { status: "expired" } });
    expect(cancelIntentMock.mock.invocationCallOrder[0]).toBeLessThan(updatePayments.mock.invocationCallOrder[0]);
  });

  testCase(POLL, {
    no: "04",
    category: "Business Logic",
    scenario: "เกินเวลาแต่ยกเลิกไม่ได้ (เพิ่งจ่าย) → คง pending รอ webhook",
    prerequisites: "cancelIntent คืน false",
    data: "id 12",
    steps: ["GET สถานะ"],
    expected: "200 pending ไม่แก้ DB",
  }, async () => {
    expiresAtMock.mockReturnValue(new Date(Date.now() - ONE_MINUTE_MS));
    cancelIntentMock.mockResolvedValue(false);
    const { data } = await askStatus("12");
    expect(data.status).toBe("pending");
    expect(updatePayments).not.toHaveBeenCalled();
  });

  testCase(POLL, {
    no: "05",
    category: "Security",
    scenario: "ไม่ login → 401 · ของคนอื่น / ไม่มี / id ผิด → 404",
    prerequisites: "-",
    data: "ไม่มี token, customerPayment = null, id abc",
    steps: ["GET ทั้ง 3 กรณี"],
    expected: "401, 404, 404",
  }, async () => {
    currentCustomerMock.mockResolvedValueOnce(null);
    expect((await askStatus("12")).status).toBe(401);
    customerPaymentMock.mockResolvedValueOnce(null);
    expect((await askStatus("12")).status).toBe(404);
    expect((await askStatus("abc")).status).toBe(404);
    expect(getIntentMock).not.toHaveBeenCalled();
  });
});
