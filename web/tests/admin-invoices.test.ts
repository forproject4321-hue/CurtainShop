// ทดสอบ API ออกใบแจ้งหนี้ฝั่งแอดมิน
//   POST /api/admin/invoices   ออกใบแจ้งหนี้มัดจำ / คงเหลือ   app/api/admin/invoices/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ยิง FlowAccount จริง ไม่ส่ง LINE จริง: จำลอง getSession, prisma, flowAccount, notifyInvoiceIssued
import { POST as createInvoice } from "@/app/api/admin/invoices/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { flowAccount } from "@/lib/flowaccount";
import { notifyInvoiceIssued } from "@/lib/line";
import { today } from "@/lib/documents";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    quotation: { findUnique: jest.fn() },
    invoice: { create: jest.fn() },
  },
}));
jest.mock("@/lib/flowaccount", () => ({ flowAccount: jest.fn() }));
// แจ้งเตือน LINE เทสแยกไว้ใน tests/line.test.ts แล้ว ที่นี่จำลองไว้ ไม่ให้ไปคิวรี่ DB / ส่ง LINE
jest.mock("@/lib/line", () => ({ notifyInvoiceIssued: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findQuotation = prisma.quotation.findUnique as jest.Mock;
const createInvoiceRow = prisma.invoice.create as jest.Mock;
const flowAccountMock = flowAccount as jest.Mock;
const notifyMock = notifyInvoiceIssued as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
// ใบเสนอราคา 30 ลูกค้าอนุมัติแล้ว ใบสัญญาตรวจผ่านแล้ว มีใน FA แล้ว ยังไม่เคยออกใบแจ้งหนี้
const QUOTATION = {
  quotation_id: 30,
  status: "accepted",
  total_amount: "10700.00",
  deposit_amount: "5350.00", // Decimal จาก DB มาเป็นข้อความ
  flowaccount_record_id: BigInt(555),
  flowaccount_serial: "QT2026120005",
  set_count: 2, // ติดเหมือนกัน 2 ชุด
  // ผ้ามีห้อง + ขนาด · รางแบบชุดไม่มีห้องและไม่มีขนาด (width/height = null)
  quotation_item: [
    { width: "2.00", height: "2.50", quantity: 1, room_name: "ห้องนอน", product: { name: "BK-101 ผ้าม่านกันแสงสีเทา", price_unit: "ตร.ม." } },
    { width: null, height: null, quantity: 2, room_name: null, product: { name: "RL-01 รางม่านอลูมิเนียม", price_unit: "ชุด" } },
  ],
  details: {
    project_name: "บ้านคุณสมชาย",
    customer: { contact_group: "person", name: "สมชาย ใจดี", phone: "0812345678", address: "12 ถ.สุขุมวิท", fa_contact_id: 88 },
  },
  contract: { status: "accepted" },
  invoice: [],
};

// FA สร้างใบแจ้งหนี้สำเร็จ (หน้าตาเหมือนที่ FA ตอบจริง)
const FA_OK = { status: 200, data: { status: true, data: { recordId: 777, documentSerial: "BN2026120001" } } };

// ยิง POST /api/admin/invoices แล้วได้ { status, data }
async function callCreate(body: unknown) {
  const request = new Request("http://localhost/api/admin/invoices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await createInvoice(request);
  return { status: response.status, data: await response.json() };
}

// payload ที่ส่งไป FA ครั้งแรก
function sentPayload() {
  return flowAccountMock.mock.calls[0][2];
}

beforeEach(() => {
  jest.clearAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2 }); // login อยู่
  findQuotation.mockResolvedValue(QUOTATION);
  flowAccountMock.mockResolvedValue(FA_OK);
  createInvoiceRow.mockResolvedValue({ invoice_id: 40 });
});

// TODO: เทียบเลข UC กับเล่ม (ออกใบแจ้งหนี้มัดจำ · Activity Diagram 3-4)
const INV = { code: "INV", ref: "UC 15", verified: false };

// ============================================================
// บล็อก 2: ออกใบแจ้งหนี้สำเร็จ
// ============================================================
describe("ออกใบแจ้งหนี้มัดจำสำเร็จ", () => {
  testCase(INV, {
    no: "01",
    category: "Invoice",
    scenario: "ออกสำเร็จ → upgrade ใบเสนอราคาใน FA + บันทึก DB + แจ้ง LINE",
    prerequisites: "login อยู่ · ใบเสนอราคา 30 ใบสัญญา accepted · มีเลข FA · ยังไม่มีใบแจ้งหนี้",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices", "ตรวจ payload ที่ส่ง FA, แถวที่บันทึก และการแจ้งเตือน"],
    expected: "201 { invoice_id: 40 } · FA ได้ upgrade อ้างอิง QT2026120005 ยอด 5,350 · DB บันทึกเลข FA · แจ้ง LINE ใบ 40",
  }, async () => {
    const { status, data } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(201);
    expect(data).toEqual({ invoice_id: 40 });

    // FA: upgrade จากใบเสนอราคา
    expect(flowAccountMock).toHaveBeenCalledWith("POST", "/upgrade/billing-notes", expect.any(Object));
    const payload = sentPayload();
    expect(payload.documentStructureType).toBe("UpgradeSimpleDocument");
    expect(payload.documentReference).toEqual([
      { recordId: 555, referenceDocumentSerial: "QT2026120005", referenceDocumentType: 3 },
    ]);
    expect(payload.grandTotal).toBe(5350);
    expect(payload.items[0].name).toBe("ค่ามัดจำ ใบเสนอราคา QT2026120005");
    expect(payload.contactName).toBe("สมชาย ใจดี");
    expect(payload.contactId).toBe(88);
    expect(payload.reference).toBe("QT2026120005");
    expect(payload.projectName).toBe("บ้านคุณสมชาย");
    expect(payload.dueDate).toBe(today(7));

    // รายการสินค้าเป็นข้อความใต้ชื่อรายการ (ไม่มีราคา) + บอกจำนวนชุด
    expect(payload.items[0].description).toBe(
      "รายการตามใบเสนอราคา ติดเหมือนกัน 2 ชุด\n" +
      "1. BK-101 ผ้าม่านกันแสงสีเทา (ห้องนอน) กว้าง 2 × สูง 2.5 ม. × 1\n" +
      "2. RL-01 รางม่านอลูมิเนียม × 2",
    );
    // หมายเหตุ: งวดมัดจำจากยอดเต็ม + เงื่อนไขร้าน 3 ข้อ (SHOP_REMARKS)
    expect(payload.remarks).toBe(
      "แบ่งชำระงวดที่ 1 (มัดจำ) จากยอดรวม 10,700.00 บาท ตามใบเสนอราคา QT2026120005\n" +
      "1. ราคาข้างต้นเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว\n" +
      "2. กำหนดยืนราคา 30 วัน นับจากวันที่เสนอราคา\n" +
      "3. ส่งมอบงาน/ส่งของ 90 วัน",
    );

    // DB: บันทึกหลัง FA ผ่าน พร้อมเลขเอกสาร FA
    expect(createInvoiceRow).toHaveBeenCalledWith({
      data: {
        quotation_id: 30,
        type: "deposit",
        amount: 5350,
        due_date: new Date(today(7)),
        flowaccount_record_id: BigInt(777),
        flowaccount_serial: "BN2026120001",
      },
    });

    // LINE: แจ้งใบที่เพิ่งสร้าง
    expect(notifyMock).toHaveBeenCalledWith(40);
  });

  testCase(INV, {
    no: "10",
    category: "Invoice",
    scenario: "ติดชุดเดียว → หัวรายการไม่บอกจำนวนชุด",
    prerequisites: "เหมือน INV-01 แต่ set_count = 1",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices", "ตรวจ description ที่ส่ง FA"],
    expected: "201 · description ไม่มีคำว่า \"ติดเหมือนกัน\"",
  }, async () => {
    findQuotation.mockResolvedValue({ ...QUOTATION, set_count: 1 });
    const { status } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(201);
    const description = sentPayload().items[0].description;
    expect(description.startsWith("รายการตามใบเสนอราคา")).toBe(true);
    expect(description).not.toContain("ติดเหมือนกัน");
  });
});

// ============================================================
// บล็อก 3: login + ค่าที่ส่งมา
// ============================================================
describe("ตรวจ login และค่าที่ส่งมา", () => {
  testCase(INV, {
    no: "02",
    category: "Authentication",
    scenario: "ยังไม่ login → 401",
    prerequisites: "ไม่มี session แอดมิน",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices"],
    expected: "401 · ไม่หาใบเสนอราคา ไม่ยิง FA",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(401);
    expect(findQuotation).not.toHaveBeenCalled();
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  const badBodies: [string, unknown][] = [
    ["ไม่ส่ง quotation_id", { type: "deposit" }],
    ["quotation_id เป็นตัวอักษร", { quotation_id: "abc", type: "deposit" }],
    ["quotation_id ติดลบ", { quotation_id: -1, type: "deposit" }],
    ["type ที่ไม่รู้จัก", { quotation_id: 30, type: "receipt" }],
    ["ไม่ส่ง type", { quotation_id: 30 }],
  ];
  testCaseEach(INV, badBodies, {
    no: "03",
    category: "Validation",
    scenario: "ค่าที่ส่งมาผิดรูปแบบ → 400",
    prerequisites: "login อยู่",
    data: "ไม่มี quotation_id, \"abc\", -1, type = receipt, ไม่มี type",
    steps: ["POST /api/admin/invoices"],
    expected: "400 · ไม่หาใบเสนอราคา ไม่ยิง FA",
  }, async ([, body]) => {
    const { status } = await callCreate(body);
    expect(status).toBe(400);
    expect(findQuotation).not.toHaveBeenCalled();
    expect(flowAccountMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: เอกสารยังไม่พร้อม (404 / 409) → ไม่ยิง FA
// ============================================================
describe("เอกสารยังไม่พร้อมออกใบแจ้งหนี้", () => {
  testCase(INV, {
    no: "04",
    category: "Business Logic",
    scenario: "ไม่พบใบเสนอราคา → 404",
    prerequisites: "ไม่มีใบเสนอราคา 99",
    data: "quotation_id = 99 · type = deposit",
    steps: ["POST /api/admin/invoices"],
    expected: "404 ไม่พบใบเสนอราคา · ไม่ยิง FA",
  }, async () => {
    findQuotation.mockResolvedValue(null);
    const { status, data } = await callCreate({ quotation_id: 99, type: "deposit" });
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบเสนอราคา");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  const notReady: [string, object | null][] = [
    ["ใบสัญญายังไม่เซ็น", { status: "pending" }],
    ["เซ็นแล้ว แต่ร้านยังไม่ตรวจ", { status: "signed" }],
    ["ยังไม่มีใบสัญญา", null],
  ];
  testCaseEach(INV, notReady, {
    no: "05",
    category: "Business Logic",
    scenario: "ใบสัญญายังไม่ผ่านการตรวจสอบ → 409",
    prerequisites: "ใบเสนอราคา 30 ใบสัญญาไม่ใช่ accepted",
    data: "contract = pending, signed, ไม่มี",
    steps: ["POST /api/admin/invoices"],
    expected: "409 ใบสัญญายังไม่ผ่านการตรวจสอบ ออกใบแจ้งหนี้ไม่ได้ · ไม่ยิง FA",
  }, async ([, contract]) => {
    findQuotation.mockResolvedValue({ ...QUOTATION, contract: contract });
    const { status, data } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(409);
    expect(data.error).toBe("ใบสัญญายังไม่ผ่านการตรวจสอบ ออกใบแจ้งหนี้ไม่ได้");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(INV, {
    no: "06",
    category: "Business Logic",
    scenario: "ใบเสนอราคายังไม่มีใน FA → 409",
    prerequisites: "ใบเสนอราคา 30 ไม่มี flowaccount_record_id",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices"],
    expected: "409 ใบเสนอราคานี้ยังไม่มีใน FlowAccount · ไม่ยิง FA",
  }, async () => {
    findQuotation.mockResolvedValue({ ...QUOTATION, flowaccount_record_id: null });
    const { status, data } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(409);
    expect(data.error).toBe("ใบเสนอราคานี้ยังไม่มีใน FlowAccount");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(INV, {
    no: "07",
    category: "Business Logic",
    scenario: "เคยออกใบแจ้งหนี้มัดจำแล้ว (กดซ้ำ) → 409",
    prerequisites: "ใบเสนอราคา 30 มีใบแจ้งหนี้ type deposit แล้ว",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices"],
    expected: "409 ใบเสนอราคานี้ออกใบแจ้งหนี้มัดจำแล้ว · ไม่ยิง FA ไม่บันทึกซ้ำ",
  }, async () => {
    findQuotation.mockResolvedValue({ ...QUOTATION, invoice: [{ type: "deposit" }] });
    const { status, data } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(409);
    expect(data.error).toBe("ใบเสนอราคานี้ออกใบแจ้งหนี้มัดจำแล้ว");
    expect(flowAccountMock).not.toHaveBeenCalled();
    expect(createInvoiceRow).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4.1: งวดคงเหลือ
// ============================================================
describe("ออกใบแจ้งหนี้คงเหลือ", () => {
  // งานเสร็จแล้ว ออกใบมัดจำไปแล้ว · ยอดไม่ลงตัวครึ่ง ไว้เช็กว่าใช้ ยอดรวม - มัดจำ จริง
  const JOB_DONE = {
    ...QUOTATION, total_amount: "10700.01", deposit_amount: "5350.00",
    job: { status: "completed" }, invoice: [{ type: "deposit" }],
  };

  testCase(INV, {
    no: "11",
    category: "Invoice",
    scenario: "งานเสร็จแล้ว → สร้างใบใหม่ใน FA (ไม่ upgrade ซ้ำ) ยอด = รวม - มัดจำ",
    prerequisites: "งาน completed · มีใบมัดจำแล้ว",
    data: "quotation_id = 30 · type = balance",
    steps: ["POST /api/admin/invoices", "ตรวจ payload ที่ส่ง FA, แถวที่บันทึก และการแจ้งเตือน"],
    expected: "201 · ยิง /billing-notes ยอด 5,350.01 · DB type = balance · แจ้ง LINE",
  }, async () => {
    findQuotation.mockResolvedValue(JOB_DONE);
    const { status } = await callCreate({ quotation_id: 30, type: "balance" });
    expect(status).toBe(201);

    expect(flowAccountMock.mock.calls).toEqual([["POST", "/billing-notes", expect.any(Object)]]);
    const payload = sentPayload();
    expect(payload.documentStructureType).toBe("SimpleDocument");
    expect(payload.documentReference).toBeUndefined();
    expect(payload.reference).toBe("QT2026120005");
    expect(payload.publishedOn).toBe(today());
    expect(payload.grandTotal).toBe(5350.01);
    expect(payload.items[0].name).toBe("ค่างวดคงเหลือ ใบเสนอราคา QT2026120005");
    expect(payload.remarks).toContain("แบ่งชำระงวดที่ 2 (คงเหลือ) จากยอดรวม 10,700.01 บาท");

    expect(createInvoiceRow.mock.calls[0][0].data).toMatchObject({ quotation_id: 30, type: "balance", amount: 5350.01 });
    expect(notifyMock).toHaveBeenCalledWith(40);
  });

  const notDone: [string, object | null][] = [
    ["รอดำเนินการ", { status: "pending" }],
    ["กำลังดำเนินการ", { status: "in_progress" }],
    ["ปิดงานแล้ว", { status: "closed" }],
    ["ยังไม่มีงาน", null],
  ];
  testCaseEach(INV, notDone, {
    no: "12",
    category: "Business Logic",
    scenario: "งานไม่ได้อยู่ขั้นเสร็จสิ้น → 409",
    prerequisites: "งานไม่ใช่ completed",
    data: "job = pending, in_progress, closed, ไม่มี",
    steps: ["POST /api/admin/invoices"],
    expected: "409 · ไม่ยิง FA",
  }, async ([, job]) => {
    findQuotation.mockResolvedValue({ ...JOB_DONE, job });
    const { status } = await callCreate({ quotation_id: 30, type: "balance" });
    expect(status).toBe(409);
    expect(flowAccountMock).not.toHaveBeenCalled();
  });

  testCase(INV, {
    no: "13",
    category: "Business Logic",
    scenario: "เคยออกใบคงเหลือแล้ว (กดซ้ำ) → 409",
    prerequisites: "มีใบแจ้งหนี้ balance แล้ว",
    data: "quotation_id = 30 · type = balance",
    steps: ["POST /api/admin/invoices"],
    expected: "409 ใบเสนอราคานี้ออกใบแจ้งหนี้คงเหลือแล้ว · ไม่ยิง FA",
  }, async () => {
    findQuotation.mockResolvedValue({ ...JOB_DONE, invoice: [{ type: "deposit" }, { type: "balance" }] });
    const { status, data } = await callCreate({ quotation_id: 30, type: "balance" });
    expect(status).toBe(409);
    expect(data.error).toBe("ใบเสนอราคานี้ออกใบแจ้งหนี้คงเหลือแล้ว");
    expect(flowAccountMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 5: FA / DB ล่ม
// ============================================================
describe("ระบบภายนอกขัดข้อง", () => {
  const faFailures: [string, () => void][] = [
    ["FA ตอบ status false (เช่น upgrade ซ้ำ 70002)", () => flowAccountMock.mockResolvedValue({ status: 200, data: { status: false, code: 70002 } })],
    ["FA ตอบ 500", () => flowAccountMock.mockResolvedValue({ status: 500, data: null })],
    ["ขอ token ไม่ได้ / เน็ตหลุด (throw)", () => flowAccountMock.mockRejectedValue(new Error("network"))],
  ];
  testCaseEach(INV, faFailures, {
    no: "08",
    category: "Integration",
    scenario: "FA ไม่รับ → 502 ไม่บันทึก DB ไม่แจ้ง LINE",
    prerequisites: "เอกสารพร้อมครบ · FA ขัดข้อง",
    data: "FA status false, FA 500, throw",
    steps: ["POST /api/admin/invoices"],
    expected: "502 ส่งใบแจ้งหนี้ไป FlowAccount ไม่สำเร็จ กรุณาลองใหม่ · ไม่มีแถวใน DB · ไม่ส่ง LINE",
  }, async ([, makeFaFail]) => {
    makeFaFail();
    const { status, data } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(502);
    expect(data.error).toBe("ส่งใบแจ้งหนี้ไป FlowAccount ไม่สำเร็จ กรุณาลองใหม่");
    expect(createInvoiceRow).not.toHaveBeenCalled();
    expect(notifyMock).not.toHaveBeenCalled();
  });

  testCase(INV, {
    no: "09",
    category: "Integration",
    scenario: "FA ผ่านแต่บันทึก DB พัง → 500 ไม่แจ้ง LINE",
    prerequisites: "เอกสารพร้อมครบ · DB ขัดข้องตอน create",
    data: "quotation_id = 30 · type = deposit",
    steps: ["POST /api/admin/invoices"],
    expected: "500 · ไม่ส่ง LINE (ใบใน FA ค้าง แอดมินต้องลบเอง = ข้อจำกัดบทที่ 5)",
  }, async () => {
    createInvoiceRow.mockRejectedValue(new Error("db down"));
    const { status } = await callCreate({ quotation_id: 30, type: "deposit" });
    expect(status).toBe(500);
    expect(notifyMock).not.toHaveBeenCalled();
  });
});
