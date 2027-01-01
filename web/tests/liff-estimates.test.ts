// ทดสอบส่งใบประเมินราคา (app/api/liff/estimates/route.ts): เรื่องราง 3 แบบ + ซื้อรางเดี่ยว
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง prisma + login + ข้อมูลลูกค้า · สูตรราคาใช้ของจริง
import { POST } from "@/app/api/liff/estimates/route";
import { prisma } from "@/lib/prisma";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/prisma", () => ({
  prisma: { product: { findMany: jest.fn(), findFirst: jest.fn() }, $transaction: jest.fn() },
}));
jest.mock("@/lib/liff-auth", () => ({
  currentCustomer: jest.fn().mockResolvedValue({ customer_id: 1 }),
  unauthorized: jest.fn(),
}));
jest.mock("@/lib/buyer", () => ({ parseEstimateBuyer: () => ({ values: { name: "สมชาย" } }) }));

const CURTAIN = { product_id: 12, name: "ผ้าม่าน", base_price: 500, price_unit: "ตร.ม.", details: {} };
const STANDARD_RAIL = { product_id: 94, name: "RL-02", base_price: 950, price_unit: "เมตร", details: { tags: ["ราง"] } };
const SPECIAL_RAIL = { product_id: 95, name: "RL-03", base_price: 1800, price_unit: "ชุด", details: { tags: ["ราง"] } };
const PRODUCTS = [CURTAIN, STANDARD_RAIL, SPECIAL_RAIL];

const findStandardRail = prisma.product.findFirst as jest.Mock;
const saveEstimate = jest.fn();
const saveItems = jest.fn();

beforeEach(() => {
  (prisma.product.findMany as jest.Mock).mockImplementation(async ({ where }) => PRODUCTS.filter((p) => where.product_id.in.includes(p.product_id)));
  findStandardRail.mockResolvedValue(STANDARD_RAIL);
  saveEstimate.mockReset().mockResolvedValue({ estimate_id: 1 });
  saveItems.mockReset();
  (prisma.$transaction as jest.Mock).mockImplementation((run) => run({
    price_estimate: { create: saveEstimate },
    price_estimate_item: { createMany: saveItems },
  }));
});

function send(items: object[]) {
  return POST(new Request("http://localhost/api/liff/estimates", { method: "POST", body: JSON.stringify({ items }) }));
}

// รหัสสินค้าของแถวที่ถูกบันทึก เรียงตามลำดับ
function savedProductIds() {
  return saveItems.mock.calls[0][0].data.map((row: { product_id: number }) => row.product_id);
}

const GROUP = { code: "ADD-RAIL", ref: "-", verified: true };
const SIZE = { width: 2, height: 1.5, quantity: 1 };

describe("รางในใบประเมินราคา", () => {
  const SAVED_CASES = [
    { name: "รางมาตรฐาน (ไม่ส่งอะไรเรื่องราง)", items: [{ product_id: 12, ...SIZE }], saved: [12, 94] },
    { name: "รางพิเศษ", items: [{ product_id: 12, ...SIZE, rail_id: 95, rail_qty: 1 }], saved: [12, 95] },
    { name: "ไม่เอาราง", items: [{ product_id: 12, ...SIZE, no_rail: true }], saved: [12] },
    { name: "ซื้อรางเมตรเดี่ยว", items: [{ product_id: 94, width: 3, quantity: 1 }], saved: [94] },
    { name: "ซื้อรางชุดเดี่ยว", items: [{ product_id: 95, quantity: 2 }], saved: [95] },
    { name: "ม่าน 2 ผืน ผืนแรกไม่เอาราง", items: [{ product_id: 12, ...SIZE, no_rail: true }, { product_id: 12, ...SIZE, no_rail: false }], saved: [12, 12, 94] },
  ];
  testCaseEach(GROUP, SAVED_CASES, {
    no: "01",
    category: "Business Logic",
    scenario: "$name → บันทึกแถวสินค้าถูกต้อง",
    prerequisites: "login LIFF อยู่ มีรางมาตรฐานในระบบ",
    data: "$items",
    steps: ["ส่ง POST /api/liff/estimates"],
    expected: "ตอบ 201 และบันทึกสินค้า $saved",
  }, async ({ items, saved }) => {
    const response = await send(items);
    expect(response.status).toBe(201);
    expect(savedProductIds()).toEqual(saved);
  });

  testCase(GROUP, {
    no: "02",
    category: "Business Logic",
    scenario: "ไม่เอาราง → ยอดรวมไม่มีค่าราง",
    prerequisites: "ผ้าม่าน 500 บาท/ตร.ม. ขนาด 2 × 1.5 ม. ราง 950 บาท/เมตร",
    data: "ส่ง 2 ใบ: เอาราง / no_rail = true",
    steps: ["ส่งใบที่เอาราง", "ส่งใบที่ไม่เอาราง", "เทียบ total_price"],
    expected: "ใบที่เอารางแพงกว่า",
  }, async () => {
    await send([{ product_id: 12, ...SIZE }]);
    await send([{ product_id: 12, ...SIZE, no_rail: true }]);
    const withRail = saveEstimate.mock.calls[0][0].data.total_price;
    const withoutRail = saveEstimate.mock.calls[1][0].data.total_price;
    expect(withRail).toBeGreaterThan(withoutRail);
    expect(withoutRail).toBeGreaterThan(0);
  });

  const HIDDEN_CASES = [
    { name: "ม่านที่เอาราง", items: [{ product_id: 12, ...SIZE }], status: 400 },
    { name: "ม่านไม่เอาราง", items: [{ product_id: 12, ...SIZE, no_rail: true }], status: 201 },
  ];
  testCaseEach(GROUP, HIDDEN_CASES, {
    no: "03",
    category: "Validation",
    scenario: "ร้านซ่อนรางมาตรฐาน + $name → $status",
    prerequisites: "หารางมาตรฐานไม่เจอ",
    data: "$items",
    steps: ["ส่ง POST /api/liff/estimates"],
    expected: "ตอบ $status",
  }, async ({ items, status }) => {
    findStandardRail.mockResolvedValue(null);
    expect((await send(items)).status).toBe(status);
  });

  testCase(GROUP, {
    no: "04",
    category: "Validation",
    scenario: "ส่งรหัสผ้าม่านมาเป็นราง → 400",
    prerequisites: "login LIFF อยู่",
    data: "rail_id = 12 (ผ้าม่าน)",
    steps: ["ส่ง POST /api/liff/estimates"],
    expected: "ตอบ 400 ไม่บันทึก",
  }, async () => {
    expect((await send([{ product_id: 12, ...SIZE, rail_id: 12 }])).status).toBe(400);
    expect(saveItems).not.toHaveBeenCalled();
  });
});
