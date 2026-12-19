// ทดสอบ API ใบเสนอราคาฝั่งลูกค้า (LIFF)
//   GET  /api/liff/quotations/{id}                 ดูใบเสนอราคา        app/api/liff/quotations/[id]/route.ts
//   POST /api/liff/quotations/{id}/request-change  แจ้งแก้ไข          app/api/liff/quotations/[id]/request-change/route.ts
//   POST /api/liff/quotations/{id}/confirm         ยืนยันใบเสนอราคา   app/api/liff/quotations/[id]/confirm/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง LINE / FlowAccount จริง: จำลอง currentCustomer, customerQuotation, prisma, flowAccount
import { GET } from "@/app/api/liff/quotations/[id]/route";
import { POST as requestChange } from "@/app/api/liff/quotations/[id]/request-change/route";
import { POST as confirm } from "@/app/api/liff/quotations/[id]/confirm/route";
import { currentCustomer } from "@/lib/liff-auth";
import { customerQuotation } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { flowAccount } from "@/lib/flowaccount";
import { testCase, testCaseEach } from "./test-case";

// unauthorized เป็นฟังก์ชันธรรมดา (ตอบ 401) → ใช้ตัวจริง / currentCustomer ต้องถาม LINE → จำลอง
jest.mock("@/lib/liff-auth", () => ({
  ...jest.requireActual("@/lib/liff-auth"),
  currentCustomer: jest.fn(),
}));
jest.mock("@/lib/customer-data", () => ({ customerQuotation: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    quotation_item: { findMany: jest.fn() },
    quotation: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  },
}));
jest.mock("@/lib/flowaccount", () => ({ flowAccount: jest.fn() }));

const currentCustomerMock = currentCustomer as jest.Mock;
const customerQuotationMock = customerQuotation as jest.Mock;
const findItems = prisma.quotation_item.findMany as jest.Mock;
const findQuotation = prisma.quotation.findUnique as jest.Mock;
const updateQuotation = prisma.quotation.update as jest.Mock;
const updateManyQuotation = prisma.quotation.updateMany as jest.Mock;
const flowAccountMock = flowAccount as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
// ลูกค้า customer_id 1 (login LINE อยู่)
const CUSTOMER = { customer_id: 1 };

// ใบเสนอราคา 30 ของลูกค้าคนนี้ ยังไม่ยืนยัน ยังไม่แจ้งแก้ ยังไม่มีใบแจ้งหนี้ (รูปแบบเดียวกับที่ customerQuotation คืน)
const QUOTATION = {
  quotation_id: 30,
  serial: "QT202612140002",
  record_id: "45054971",
  total_amount: 3650,
  deposit_amount: 1825,
  created_at: "2026-12-14T10:00:00.000Z",
  confirmed_at: null,
  project_name: "บ้านคุณทิง",
  set_count: 1,
  change_request: null,
  buyer: { name: "ทิง นอง" },
  has_invoice: false,
};

// แถวที่ Prisma คืน (ซ้อน product ไว้ข้างใน)
const ITEM_ROWS = [
  { quotation_item_id: 101, width: "1", height: "1", quantity: 1, unit_price: "1750", product: { name: "BK-201 ผ้าม่าน", price_unit: "ตร.ม." } },
];

// details เดิมในใบ (ต้องอยู่ครบหลังแจ้งแก้)
const OLD_DETAILS = { project_name: "บ้านคุณทิง", customer: { name: "ทิง นอง" } };

// ยิง API แล้วได้ { status, data }
async function callGet(id: string) {
  const request = new Request(`http://localhost/api/liff/quotations/${id}`);
  const response = await GET(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

async function callRequestChange(id: string, body: unknown) {
  const request = new Request(`http://localhost/api/liff/quotations/${id}/request-change`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await requestChange(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

async function callConfirm(id: string) {
  const request = new Request(`http://localhost/api/liff/quotations/${id}/confirm`, { method: "POST" });
  const response = await confirm(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.clearAllMocks();
  currentCustomerMock.mockResolvedValue(CUSTOMER);             // login LINE อยู่
  customerQuotationMock.mockResolvedValue(QUOTATION);          // เจอใบ 30 ของลูกค้าคนนี้
  findItems.mockResolvedValue(ITEM_ROWS);
  findQuotation.mockResolvedValue({ details: OLD_DETAILS });
  updateQuotation.mockResolvedValue({});
  updateManyQuotation.mockResolvedValue({ count: 1 });
  flowAccountMock.mockResolvedValue({ status: 200, data: { status: true } }); // FA รับ
});

// TODO: เทียบเลข UC กับเล่ม (ลูกค้าตรวจสอบ / ยืนยัน / แจ้งแก้ไขใบเสนอราคา · Activity Diagram 3-4)
const LQT = { code: "LQT", ref: "UC ?", verified: false };

// ============================================================
// บล็อก 2: ดูใบเสนอราคา (GET)
// ============================================================
describe("ดูใบเสนอราคา", () => {
  testCase(LQT, {
    no: "01",
    category: "Quotation",
    scenario: "ใบของตัวเอง → ได้ใบ + รายการสินค้าแบบแบน",
    prerequisites: "login LINE อยู่ (customer_id 1) · ใบ 30 เป็นของลูกค้าคนนี้",
    data: "id = 30",
    steps: ["GET /api/liff/quotations/30", "ตรวจ status และ items"],
    expected: "200 { quotation, items } · items มี name / price_unit อยู่ชั้นนอก ไม่ซ้อนใน product",
  }, async () => {
    const { status, data } = await callGet("30");
    expect(status).toBe(200);
    expect(data.quotation.quotation_id).toBe(30);
    expect(data.items).toEqual([
      { quotation_item_id: 101, name: "BK-201 ผ้าม่าน", price_unit: "ตร.ม.", width: "1", height: "1", quantity: 1, unit_price: "1750" },
    ]);
  });

  testCase(LQT, {
    no: "02",
    category: "Authentication",
    scenario: "ไม่ได้ login LINE → 401",
    prerequisites: "ไม่มี token / token ไม่ถูกต้อง",
    data: "id = 30",
    steps: ["GET /api/liff/quotations/30"],
    expected: "401 และไม่ค้นใบเสนอราคา",
  }, async () => {
    currentCustomerMock.mockResolvedValue(null);
    const { status } = await callGet("30");
    expect(status).toBe(401);
    expect(customerQuotationMock).not.toHaveBeenCalled();
  });

  testCaseEach(LQT, ["abc", "1.5", "-1", ""], {
    no: "03",
    category: "Validation",
    scenario: "id ไม่ใช่ตัวเลขล้วน → 404",
    prerequisites: "login LINE อยู่",
    data: 'id = "abc", "1.5", "-1", ""',
    steps: ["GET /api/liff/quotations/{id}"],
    expected: "404 ไม่พบใบเสนอราคา และไม่ค้น DB",
  }, async (id) => {
    const { status, data } = await callGet(id);
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบเสนอราคา");
    expect(customerQuotationMock).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "04",
    category: "Authorization",
    scenario: "ใบของลูกค้าคนอื่น / ไม่มีใบนี้ → 404",
    prerequisites: "login LINE อยู่ · customerQuotation ไม่เจอใบ (กรองเจ้าของแล้ว)",
    data: "id = 999",
    steps: ["GET /api/liff/quotations/999"],
    expected: "404 ไม่พบใบเสนอราคา (ไม่บอกว่าใบของคนอื่นมีอยู่จริง)",
  }, async () => {
    customerQuotationMock.mockResolvedValue(null);
    const { status, data } = await callGet("999");
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบเสนอราคา");
  });

  testCase(LQT, {
    no: "05",
    category: "Error Handling",
    scenario: "DB ล่ม → 500 ตอบเป็น JSON",
    prerequisites: "login LINE อยู่ · DB โยน error",
    data: "id = 30",
    steps: ["GET /api/liff/quotations/30"],
    expected: "500 { error } (หน้าเว็บอ่านข้อความได้)",
  }, async () => {
    customerQuotationMock.mockRejectedValue(new Error("DB down"));
    const { status, data } = await callGet("30");
    expect(status).toBe(500);
    expect(data.error).toBe("DB down");
  });
});

// ============================================================
// บล็อก 3: แจ้งแก้ไข (request-change)
// ============================================================
describe("แจ้งแก้ไขใบเสนอราคา", () => {
  testCase(LQT, {
    no: "06",
    category: "Quotation",
    scenario: "แจ้งแก้สำเร็จ → บันทึก change_request โดย details เดิมอยู่ครบ",
    prerequisites: "login LINE อยู่ · ใบ 30 ยังไม่ยืนยัน ยังไม่มีใบแจ้งหนี้",
    data: '{ note: "  ห้องนอนกว้าง 2.2 ม.  " }',
    steps: ["POST /api/liff/quotations/30/request-change", "ตรวจสิ่งที่บันทึกลง details"],
    expected: "200 · note ตัดช่องว่างหัวท้าย · project_name และ customer ยังอยู่",
  }, async () => {
    const { status, data } = await callRequestChange("30", { note: "  ห้องนอนกว้าง 2.2 ม.  " });
    expect(status).toBe(200);
    expect(data.change_request.note).toBe("ห้องนอนกว้าง 2.2 ม.");

    const saved = updateQuotation.mock.calls[0][0].data.details;
    expect(saved.project_name).toBe("บ้านคุณทิง");
    expect(saved.customer).toEqual({ name: "ทิง นอง" });
    expect(saved.change_request.note).toBe("ห้องนอนกว้าง 2.2 ม.");
  });

  testCaseEach(LQT, [{}, { note: "" }, { note: "   " }], {
    no: "07",
    category: "Validation",
    scenario: "ไม่มีข้อความ / ข้อความว่าง → 400",
    prerequisites: "login LINE อยู่",
    data: '{}, { note: "" }, { note: "   " }',
    steps: ["POST /api/liff/quotations/30/request-change"],
    expected: "400 กรุณาระบุสิ่งที่ต้องแก้ไข และไม่บันทึก",
  }, async (body) => {
    const { status, data } = await callRequestChange("30", body);
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณาระบุสิ่งที่ต้องแก้ไข");
    expect(updateQuotation).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "08",
    category: "Validation",
    scenario: "ข้อความยาวเกิน 500 ตัว → 400",
    prerequisites: "login LINE อยู่",
    data: "note = ตัวอักษร 501 ตัว",
    steps: ["POST /api/liff/quotations/30/request-change"],
    expected: "400 ข้อความยาวไม่เกิน 500 ตัวอักษร",
  }, async () => {
    const { status, data } = await callRequestChange("30", { note: "ก".repeat(501) });
    expect(status).toBe(400);
    expect(data.error).toBe("ข้อความยาวไม่เกิน 500 ตัวอักษร");
    expect(updateQuotation).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "09",
    category: "Business Logic",
    scenario: "ใบที่ยืนยันแล้ว → แจ้งแก้ไม่ได้ 409",
    prerequisites: "login LINE อยู่ · ใบ 30 ยืนยันแล้ว",
    data: '{ note: "ขอแก้" }',
    steps: ["POST /api/liff/quotations/30/request-change"],
    expected: "409 ยืนยันใบเสนอราคานี้แล้ว",
  }, async () => {
    customerQuotationMock.mockResolvedValue({ ...QUOTATION, confirmed_at: "2026-12-15T09:00:00.000Z" });
    const { status, data } = await callRequestChange("30", { note: "ขอแก้" });
    expect(status).toBe(409);
    expect(data.error).toBe("ยืนยันใบเสนอราคานี้แล้ว");
  });

  testCase(LQT, {
    no: "10",
    category: "Business Logic",
    scenario: "ร้านออกใบแจ้งหนี้แล้ว → แจ้งแก้ไม่ได้ 409",
    prerequisites: "login LINE อยู่ · ใบ 30 มีใบแจ้งหนี้แล้ว",
    data: '{ note: "ขอแก้" }',
    steps: ["POST /api/liff/quotations/30/request-change"],
    expected: "409 ร้านออกใบแจ้งหนี้แล้ว กรุณาติดต่อร้านทางแชท",
  }, async () => {
    customerQuotationMock.mockResolvedValue({ ...QUOTATION, has_invoice: true });
    const { status, data } = await callRequestChange("30", { note: "ขอแก้" });
    expect(status).toBe(409);
    expect(data.error).toBe("ร้านออกใบแจ้งหนี้แล้ว กรุณาติดต่อร้านทางแชท");
  });

  testCase(LQT, {
    no: "11",
    category: "Authorization",
    scenario: "แจ้งแก้ใบของลูกค้าคนอื่น → 404",
    prerequisites: "login LINE อยู่ · ใบ 999 ไม่ใช่ของลูกค้าคนนี้",
    data: '{ note: "ขอแก้" }',
    steps: ["POST /api/liff/quotations/999/request-change"],
    expected: "404 ไม่พบใบเสนอราคา และไม่บันทึก",
  }, async () => {
    customerQuotationMock.mockResolvedValue(null);
    const { status } = await callRequestChange("999", { note: "ขอแก้" });
    expect(status).toBe(404);
    expect(updateQuotation).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: ยืนยันใบเสนอราคา (confirm)
// ============================================================
describe("ยืนยันใบเสนอราคา", () => {
  testCase(LQT, {
    no: "12",
    category: "Quotation",
    scenario: "ยืนยันสำเร็จ → FA เปลี่ยนเป็นอนุมัติ + บันทึก confirmed_at",
    prerequisites: "login LINE อยู่ · ใบ 30 ยังไม่ยืนยัน มี record_id ใน FA ยังไม่มีใบแจ้งหนี้",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm", "ตรวจการเรียก FA และการบันทึก"],
    expected: "200 { confirmed_at } · เรียก FA /quotations/45054971/status/approved · บันทึกแบบ confirmed_at: null",
  }, async () => {
    const { status, data } = await callConfirm("30");
    expect(status).toBe(200);
    expect(data.confirmed_at).toBeTruthy();
    expect(flowAccountMock).toHaveBeenCalledWith("POST", "/quotations/45054971/status/approved");
    expect(updateManyQuotation.mock.calls[0][0].where).toEqual({ quotation_id: 30, confirmed_at: null });
  });

  testCase(LQT, {
    no: "13",
    category: "Business Logic",
    scenario: "ยืนยันซ้ำ → 409 และไม่ยิง FA",
    prerequisites: "login LINE อยู่ · ใบ 30 ยืนยันแล้ว",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm"],
    expected: "409 ยืนยันใบเสนอราคานี้แล้ว",
  }, async () => {
    customerQuotationMock.mockResolvedValue({ ...QUOTATION, confirmed_at: "2026-12-15T09:00:00.000Z" });
    const { status, data } = await callConfirm("30");
    expect(status).toBe(409);
    expect(data.error).toBe("ยืนยันใบเสนอราคานี้แล้ว");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "14",
    category: "Business Logic",
    scenario: "แจ้งแก้ไว้แล้ว → ยืนยันใบเดิมไม่ได้ 409",
    prerequisites: "login LINE อยู่ · ใบ 30 มี change_request",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm"],
    expected: "409 แจ้งแก้ไขไว้แล้ว รอร้านส่งใบเสนอราคาฉบับแก้ไข",
  }, async () => {
    customerQuotationMock.mockResolvedValue({ ...QUOTATION, change_request: { note: "ขอแก้", requested_at: "2026-12-15T09:00:00.000Z" } });
    const { status, data } = await callConfirm("30");
    expect(status).toBe(409);
    expect(data.error).toBe("แจ้งแก้ไขไว้แล้ว รอร้านส่งใบเสนอราคาฉบับแก้ไข");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "15",
    category: "Error Handling",
    scenario: "FA ไม่รับ → 502 และไม่บันทึกฝั่งเรา",
    prerequisites: "login LINE อยู่ · FA ตอบ status: false",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm"],
    expected: "502 และไม่บันทึก confirmed_at (สองระบบตรงกัน)",
  }, async () => {
    flowAccountMock.mockResolvedValue({ status: 200, data: { status: false } });
    const { status } = await callConfirm("30");
    expect(status).toBe(502);
    expect(updateManyQuotation).not.toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "16",
    category: "Business Logic",
    scenario: "มีใบแจ้งหนี้แล้ว → ไม่ยิง FA แต่ยังบันทึก confirmed_at",
    prerequisites: "login LINE อยู่ · ใบ 30 มีใบแจ้งหนี้แล้ว (FA ล็อกใบ)",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm"],
    expected: "200 · ไม่เรียก FA · บันทึก confirmed_at",
  }, async () => {
    customerQuotationMock.mockResolvedValue({ ...QUOTATION, has_invoice: true });
    const { status } = await callConfirm("30");
    expect(status).toBe(200);
    expect(flowAccountMock).not.toHaveBeenCalled();
    expect(updateManyQuotation).toHaveBeenCalled();
  });

  testCase(LQT, {
    no: "17",
    category: "Authentication",
    scenario: "ไม่ได้ login LINE → 401",
    prerequisites: "ไม่มี token",
    data: "id = 30",
    steps: ["POST /api/liff/quotations/30/confirm"],
    expected: "401 และไม่ยิง FA ไม่บันทึก",
  }, async () => {
    currentCustomerMock.mockResolvedValue(null);
    const { status } = await callConfirm("30");
    expect(status).toBe(401);
    expect(flowAccountMock).not.toHaveBeenCalled();
    expect(updateManyQuotation).not.toHaveBeenCalled();
  });
});
