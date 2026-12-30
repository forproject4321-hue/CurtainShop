// ทดสอบว่าเน็ตหลุดระหว่างเรากับ Stripe แล้วไม่เกิด QR ซ้อน (lib/stripe.ts)  รันด้วย: npm test
//   ใช้ Stripe SDK ตัวจริง แต่เปลี่ยนปลายทางเป็น Stripe จำลองในไฟล์นี้ (ไม่ต่อเน็ต ไม่ใช้ key จริง)
//   Stripe จำลองทำแบบของจริง: ได้ Idempotency-Key เดิม = คืนรายการเดิม ไม่สร้างใหม่

import { testCase } from "./test-case";

// ============================================================
// บล็อก 1: Stripe จำลอง
// ============================================================
const mockKeys: (string | null)[] = [];              // key ของทุกคำขอที่มาถึง
const mockCreated = new Map<string, object>();       // รายการที่ถูกสร้างจริง (key → PaymentIntent)
let mockDropFirstReply = false;                      // true = สร้างแล้วแต่คำตอบหายกลางทาง 1 ครั้ง

async function mockFetch(_url: string, init: RequestInit) {
  const key = new Headers(init.headers).get("Idempotency-Key");
  mockKeys.push(key);

  // ไม่มี key = Stripe แยกไม่ออกว่าซ้ำ จึงสร้างใหม่ทุกครั้ง
  const saveAs = key ?? `no-key-${mockKeys.length}`;
  if (!mockCreated.has(saveAs)) {
    mockCreated.set(saveAs, { id: `pi_${mockCreated.size + 1}`, object: "payment_intent", status: "requires_action", created: 1 });
  }

  if (mockDropFirstReply) {
    mockDropFirstReply = false;
    throw Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
  }
  return new Response(JSON.stringify(mockCreated.get(saveAs)), { status: 200 });
}

jest.mock("stripe", () => {
  const actual = jest.requireActual("stripe");
  const RealStripe = actual.default ?? actual;
  return {
    __esModule: true,
    default: class extends RealStripe {
      constructor(key: string) {
        super(key, { httpClient: RealStripe.createFetchHttpClient((url: string, init: RequestInit) => mockFetch(url, init)) });
      }
    },
  };
});

// lib/stripe.ts อ่าน key ตอนโหลดไฟล์ → ต้องตั้งก่อน import
process.env.STRIPE_SECRET_KEY = "sk_test_for_jest_only";

let stripeLib: typeof import("@/lib/stripe");
beforeAll(async () => {
  stripeLib = await import("@/lib/stripe");
});

beforeEach(() => {
  mockKeys.length = 0;
  mockCreated.clear();
  mockDropFirstReply = false;
});

const createQr = () => stripeLib.createPromptPay(100, { invoice_id: "1" }, "test@example.com");

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const STRIPE = { code: "ADD-STRIPE", ref: "-", verified: true };

// ============================================================
// บล็อก 2: idempotency key
// ============================================================
describe("สร้าง QR ซ้ำ", () => {
  testCase(STRIPE, {
    no: "01",
    category: "Reliability",
    scenario: "เน็ตหลุดหลัง Stripe สร้าง QR แล้ว → ส่งซ้ำแล้วได้รายการเดิม ไม่เกิด QR ซ้อน",
    prerequisites: "Stripe จำลองทิ้งคำตอบครั้งแรก",
    data: "ยอด 100 บาท",
    steps: ["createPromptPay() 1 ครั้ง", "คำตอบแรกหาย SDK ส่งซ้ำเอง", "นับคำขอ key และรายการที่ถูกสร้าง"],
    expected: "ส่ง 2 คำขอ key เดียวกัน เกิด 1 รายการ",
  }, async () => {
    mockDropFirstReply = true;
    const intent = await createQr();

    expect(mockKeys).toHaveLength(2);
    expect(mockKeys[0]).toBeTruthy();
    expect(mockKeys[1]).toBe(mockKeys[0]);
    expect(mockCreated.size).toBe(1);
    expect(intent.id).toBe("pi_1");
  });

  testCase(STRIPE, {
    no: "02",
    category: "Reliability",
    scenario: "เรียกสร้าง QR 2 ครั้ง (เช่น กดปุ่มเบิ้ล) → key ไม่กันให้ ได้ 2 รายการ",
    prerequisites: "เน็ตปกติ",
    data: "ใบแจ้งหนี้ใบเดียวกัน ยอด 100 บาท",
    steps: ["createPromptPay() 2 ครั้งพร้อมกัน", "นับรายการที่ถูกสร้าง"],
    expected: "2 key 2 รายการ (ต้องกันที่ปุ่มและ route)",
  }, async () => {
    const [first, second] = await Promise.all([createQr(), createQr()]);

    expect(mockKeys[0]).not.toBe(mockKeys[1]);
    expect(first.id).not.toBe(second.id);
    expect(mockCreated.size).toBe(2);
  });
});
