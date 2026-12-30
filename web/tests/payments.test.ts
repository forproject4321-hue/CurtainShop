// ทดสอบบันทึกว่าจ่ายแล้ว (lib/payments.ts → markPaid)  รันด้วย: npm test
//   ใช้ตารางจำลองในหน่วยความจำ ไม่ต่อ DB จริง → เช็กผลลัพธ์ในตาราง ไม่ใช่แค่ว่าเรียกคำสั่งอะไร

import type { Prisma } from "@/lib/generated/prisma/client";
import { markPaid } from "@/lib/payments";
import { testCase, testCaseEach } from "./test-case";

// ============================================================
// บล็อก 1: ตารางจำลอง
// ============================================================
type PaymentRow = { payment_id: number; invoice_id: number; status: string; paid_at: Date | null };
type JobRow = { quotation_id: number; status: string; started_at: Date | null };

let payments: PaymentRow[];
let jobs: JobRow[];
const invoices = [
  { invoice_id: 5, quotation_id: 30, type: "deposit" },
  { invoice_id: 6, quotation_id: 30, type: "balance" },
];

// เทียบ 1 แถวกับ where รองรับ 2 แบบที่ markPaid ใช้: { status: "pending" } และ { status: { not: "paid" } }
function matches(row: object, where: object) {
  return Object.entries(where).every(([column, rule]) => {
    const value = row[column as keyof typeof row];
    if (typeof rule === "object") return value !== rule.not;
    return value === rule;
  });
}

const fakeTx = {
  payment: {
    updateMany: async ({ where, data }: { where: object; data: object }) => {
      const found = payments.filter((row) => matches(row, where));
      found.forEach((row) => Object.assign(row, data));
      return { count: found.length };
    },
    findUniqueOrThrow: async ({ where }: { where: { payment_id: number } }) => {
      const row = payments.find((payment) => payment.payment_id === where.payment_id);
      if (!row) throw new Error("ไม่พบ payment");
      return { ...row, invoice: invoices.find((invoice) => invoice.invoice_id === row.invoice_id) };
    },
  },
  job: {
    upsert: async ({ where, create, update }: { where: { quotation_id: number }; create: { quotation_id: number }; update: object }) => {
      const existing = jobs.find((job) => job.quotation_id === where.quotation_id);
      if (existing) return Object.assign(existing, update);
      const created = { status: "pending", started_at: null, ...create }; // pending = ค่าเริ่มต้นของตาราง job
      jobs.push(created);
      return created;
    },
  },
};
const tx = fakeTx as unknown as Prisma.TransactionClient;

function addPayment(payment_id: number, invoice_id: number, status: string) {
  payments.push({ payment_id, invoice_id, status, paid_at: null });
}
function statusOf(paymentId: number) {
  return payments.find((payment) => payment.payment_id === paymentId)?.status;
}

beforeEach(() => {
  payments = [];
  jobs = [];
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const PAY = { code: "ADD-PAY", ref: "-", verified: true };

// ============================================================
// บล็อก 2: markPaid
// ============================================================
describe("markPaid", () => {
  testCaseEach(PAY, ["pending", "expired"], {
    no: "01",
    category: "Business Logic",
    scenario: "เงินเข้าแล้ว → บันทึกเป็น paid แม้ QR จะหมดอายุไปก่อน",
    prerequisites: "มี payment 1 แถว",
    data: "สถานะเดิม pending, expired",
    steps: ["markPaid()", "ดูสถานะและเวลาที่จ่าย"],
    expected: "status = paid และมี paid_at",
  }, async (oldStatus) => {
    addPayment(12, 5, oldStatus);
    await markPaid(tx, 12);
    expect(statusOf(12)).toBe("paid");
    expect(payments[0].paid_at).toBeInstanceOf(Date);
  });

  testCase(PAY, {
    no: "02",
    category: "Reliability",
    scenario: "Stripe แจ้งซ้ำ 2 รอบ → รอบสองไม่ทำอะไร",
    prerequisites: "payment มัดจำ 1 แถว",
    data: "payment_id 12",
    steps: ["markPaid() 2 ครั้ง", "เทียบ paid_at และนับงาน"],
    expected: "รอบสองคืน null, paid_at เท่าเดิม, มี 1 งาน",
  }, async () => {
    addPayment(12, 5, "pending");
    await markPaid(tx, 12);
    const firstPaidAt = payments[0].paid_at;

    expect(await markPaid(tx, 12)).toBeNull();
    expect(payments[0].paid_at).toBe(firstPaidAt);
    expect(jobs).toHaveLength(1);
  });

  testCase(PAY, {
    no: "03",
    category: "Business Logic",
    scenario: "ปิด QR ที่ค้างเฉพาะใบแจ้งหนี้เดียวกัน",
    prerequisites: "ใบ 5 มี QR ค้าง (11) และแถวที่จ่าย (12) · ใบ 6 มี QR ค้าง (13)",
    data: "จ่าย payment_id 12",
    steps: ["markPaid(12)", "ดูสถานะทุกแถว"],
    expected: "11 = expired, 12 = paid, 13 = pending เหมือนเดิม",
  }, async () => {
    addPayment(11, 5, "pending");
    addPayment(12, 5, "pending");
    addPayment(13, 6, "pending");
    await markPaid(tx, 12);
    expect([statusOf(11), statusOf(12), statusOf(13)]).toEqual(["expired", "paid", "pending"]);
  });

  testCase(PAY, {
    no: "04",
    category: "Business Logic",
    scenario: "จ่ายมัดจำ → สร้างงานรอดำเนินการ ยังไม่เริ่มงาน",
    prerequisites: "ยังไม่มีงาน",
    data: "ใบแจ้งหนี้ deposit ของใบเสนอราคา 30",
    steps: ["markPaid()", "ดูตาราง job"],
    expected: "1 งาน status = pending ไม่มี started_at",
  }, async () => {
    addPayment(12, 5, "pending");
    await markPaid(tx, 12);
    expect(jobs).toEqual([{ quotation_id: 30, status: "pending", started_at: null }]);
  });

  testCase(PAY, {
    no: "05",
    category: "Business Logic",
    scenario: "มีงานอยู่แล้ว → ไม่ทับสถานะและเวลาเริ่ม",
    prerequisites: "งานของใบเสนอราคา 30 กำลังดำเนินการ",
    data: "ใบแจ้งหนี้ deposit",
    steps: ["markPaid()", "ดูตาราง job"],
    expected: "งานเดิมไม่เปลี่ยน",
  }, async () => {
    const startedAt = new Date("2026-12-01T09:00:00Z");
    jobs.push({ quotation_id: 30, status: "in_progress", started_at: startedAt });
    addPayment(12, 5, "pending");
    await markPaid(tx, 12);
    expect(jobs).toEqual([{ quotation_id: 30, status: "in_progress", started_at: startedAt }]);
  });

  testCase(PAY, {
    no: "06",
    category: "Business Logic",
    scenario: "จ่ายยอดคงเหลือ → ไม่สร้างงาน",
    prerequisites: "ยังไม่มีงาน",
    data: "ใบแจ้งหนี้ balance",
    steps: ["markPaid()", "ดูค่าที่คืนและตาราง job"],
    expected: "job = null ไม่มีงานเพิ่ม",
  }, async () => {
    addPayment(13, 6, "pending");
    const result = await markPaid(tx, 13);
    expect(result?.job).toBeNull();
    expect(jobs).toHaveLength(0);
  });
});
