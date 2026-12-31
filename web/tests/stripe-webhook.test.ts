// ทดสอบ API รับแจ้งผลจาก Stripe (POST /api/stripe/webhook)  รันด้วย: npm test
//   ตรวจลายเซ็นด้วย Stripe SDK ตัวจริง + รหัสลับสำหรับเทส · จำลองแค่ฐานข้อมูลกับ markPaid
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { markPaid } from "@/lib/payments";
import { notifyJobStatus, notifyPaymentReceived } from "@/lib/line";
import { testCase, testCaseEach } from "./test-case";

const mockTx = { name: "tx" };
jest.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { findFirst: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock("@/lib/payments", () => ({ markPaid: jest.fn() }));
jest.mock("@/lib/line", () => ({ notifyJobStatus: jest.fn(), notifyPaymentReceived: jest.fn() }));

const findPayment = prisma.payment.findFirst as jest.Mock;
const updatePayments = prisma.payment.updateMany as jest.Mock;
const transaction = prisma.$transaction as unknown as jest.Mock;
const markPaidMock = markPaid as jest.Mock;
const notifyMock = notifyPaymentReceived as jest.Mock;
const notifyJobMock = notifyJobStatus as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
const SECRET = "whsec_for_jest_only";
process.env.STRIPE_WEBHOOK_SECRET = SECRET;
process.env.STRIPE_SECRET_KEY = "sk_test_for_jest_only"; // lib/stripe.ts อ่านตอนโหลดไฟล์ → ตั้งก่อน import

let POST: typeof import("@/app/api/stripe/webhook/route").POST;
beforeAll(async () => {
  POST = (await import("@/app/api/stripe/webhook/route")).POST;
});

function eventText(type: string, intentId = "pi_AAA") {
  return JSON.stringify({ id: "evt_1", object: "event", type, data: { object: { id: intentId } } });
}
// เซ็นแบบเดียวกับที่ Stripe เซ็น
function sign(body: string, secret = SECRET, timestamp?: number) {
  return Stripe.webhooks.generateTestHeaderString({ payload: body, secret, timestamp });
}
async function send(body: string, signature: string | null) {
  const headers = new Headers();
  if (signature !== null) headers.set("stripe-signature", signature);
  const response = await POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body, headers }));
  return response.status;
}

beforeEach(() => {
  jest.resetAllMocks();
  findPayment.mockResolvedValue({ payment_id: 12 });
  transaction.mockImplementation((run) => run(mockTx));
  markPaidMock.mockResolvedValue({ payment: { payment_id: 12 }, job: null });
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const HOOK = { code: "ADD-HOOK", ref: "-", verified: true };

// ============================================================
// บล็อก 2: ลายเซ็น
// ============================================================
describe("ลายเซ็น", () => {
  const paid = eventText("payment_intent.succeeded");
  const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
  const fakes = [
    { name: "ไม่มีลายเซ็น", signature: null },
    { name: "ลายเซ็นมั่ว", signature: "t=1,v1=abc" },
    { name: "เซ็นด้วยรหัสลับอื่น", signature: sign(paid, "whsec_hacker") },
    { name: "แก้เนื้อหาหลังเซ็น", signature: sign(eventText("payment_intent.succeeded", "pi_OTHER")) },
    { name: "ลายเซ็นเก่า 10 นาที", signature: sign(paid, SECRET, tenMinutesAgo) },
  ];
  testCaseEach(HOOK, fakes, {
    no: "01",
    category: "Security",
    scenario: "คนอื่นยิงมาบอกว่าจ่ายแล้ว → ไม่รับ",
    prerequisites: "มี payment 12",
    data: "ไม่มีลายเซ็น, มั่ว, รหัสลับอื่น, แก้เนื้อหา, เก่าเกิน 5 นาที",
    steps: ["POST webhook"],
    expected: "400 ไม่แตะฐานข้อมูล",
  }, async (fake) => {
    expect(await send(paid, fake.signature)).toBe(400);
    expect(findPayment).not.toHaveBeenCalled();
    expect(markPaidMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 3: ทำตามเรื่องที่แจ้ง
// ============================================================
describe("ผลการชำระ", () => {
  testCase(HOOK, {
    no: "02",
    category: "Business Logic",
    scenario: "จ่ายสำเร็จ → หาแถวจาก qr_ref แล้ว markPaid ใน transaction",
    prerequisites: "payment 12 มี qr_ref pi_AAA",
    data: "payment_intent.succeeded",
    steps: ["POST webhook ลายเซ็นถูก"],
    expected: "200 เรียก markPaid(tx, 12) แล้วส่ง LINE",
  }, async () => {
    const body = eventText("payment_intent.succeeded");
    expect(await send(body, sign(body))).toBe(200);
    expect(findPayment).toHaveBeenCalledWith({ where: { qr_ref: "pi_AAA" } });
    expect(markPaidMock).toHaveBeenCalledWith(mockTx, 12);
    expect(notifyMock).toHaveBeenCalledWith(12);
    expect(notifyJobMock).not.toHaveBeenCalled(); // งวดคงเหลือ ไม่มีงานใหม่
  });

  testCase(HOOK, {
    no: "07",
    category: "Notification",
    scenario: "จ่ายมัดจำสำเร็จ → แจ้งรับเงินก่อน แล้วแจ้งงานรอดำเนินการ",
    prerequisites: "markPaid สร้างงาน 21",
    data: "payment_intent.succeeded",
    steps: ["POST webhook ลายเซ็นถูก"],
    expected: "200 ส่ง LINE 2 ข้อความตามลำดับ",
  }, async () => {
    markPaidMock.mockResolvedValue({ payment: { payment_id: 12 }, job: { job_id: 21 } });
    const body = eventText("payment_intent.succeeded");
    expect(await send(body, sign(body))).toBe(200);
    expect(notifyJobMock.mock.calls).toEqual([[21]]);
    expect(notifyMock.mock.invocationCallOrder[0]).toBeLessThan(notifyJobMock.mock.invocationCallOrder[0]);
  });

  testCaseEach(HOOK, ["payment_intent.payment_failed", "payment_intent.canceled"], {
    no: "03",
    category: "Business Logic",
    scenario: "จ่ายไม่สำเร็จ / ถูกยกเลิก → expired เฉพาะแถวที่ยังรอจ่าย",
    prerequisites: "payment 12",
    data: "payment_failed, canceled",
    steps: ["POST webhook"],
    expected: "200 แถว 12 ที่ pending = expired",
  }, async (type) => {
    const body = eventText(type);
    expect(await send(body, sign(body))).toBe(200);
    expect(updatePayments).toHaveBeenCalledWith({ where: { payment_id: 12, status: "pending" }, data: { status: "expired" } });
    expect(markPaidMock).not.toHaveBeenCalled();
  });

  testCase(HOOK, {
    no: "04",
    category: "Business Logic",
    scenario: "รหัสที่ไม่มีในระบบ → รับทราบเฉยๆ",
    prerequisites: "ไม่มี payment ที่ qr_ref ตรง",
    data: "payment_intent.succeeded",
    steps: ["POST webhook"],
    expected: "200 ไม่เรียก markPaid",
  }, async () => {
    findPayment.mockResolvedValue(null);
    const body = eventText("payment_intent.succeeded");
    expect(await send(body, sign(body))).toBe(200);
    expect(markPaidMock).not.toHaveBeenCalled();
  });

  testCase(HOOK, {
    no: "05",
    category: "Reliability",
    scenario: "บันทึกไม่สำเร็จ → ตอบ 500 ให้ Stripe ส่งใหม่",
    prerequisites: "markPaid error",
    data: "payment_intent.succeeded",
    steps: ["POST webhook"],
    expected: "500 ไม่ส่ง LINE",
  }, async () => {
    markPaidMock.mockRejectedValue(new Error("db down"));
    const body = eventText("payment_intent.succeeded");
    expect(await send(body, sign(body))).toBe(500);
    expect(notifyMock).not.toHaveBeenCalled();
  });

  testCase(HOOK, {
    no: "06",
    category: "Reliability",
    scenario: "Stripe แจ้งซ้ำ → ไม่ส่ง LINE ซ้ำ",
    prerequisites: "markPaid คืน null (เคยบันทึกแล้ว)",
    data: "payment_intent.succeeded",
    steps: ["POST webhook"],
    expected: "200 ไม่ส่ง LINE",
  }, async () => {
    markPaidMock.mockResolvedValue(null);
    const body = eventText("payment_intent.succeeded");
    expect(await send(body, sign(body))).toBe(200);
    expect(notifyMock).not.toHaveBeenCalled();
  });
});
