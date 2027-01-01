// ทดสอบ API สร้างใบเสนอราคา (app/api/admin/quotations/route.ts) + ปุ่ม "ดู" เอกสาร FA (app/api/admin/flowaccount/[docType]/[id]/link/route.ts)
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง และไม่ยิง FlowAccount จริง: จำลอง getSession, prisma และ lib/flowaccount ด้วย jest.fn()
import { POST } from "@/app/api/admin/quotations/route";
import { GET as getLink } from "@/app/api/admin/flowaccount/[docType]/[id]/link/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { faContactId, flowAccount, shareLink } from "@/lib/flowaccount";
import { testCase } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    price_estimate: { findUnique: jest.fn() },
    product: { findMany: jest.fn() },
    quotation: { create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  },
}));
// isDocType เป็นฟังก์ชันธรรมดา (ไม่ยิง FA) → ใช้ตัวจริง / ที่ยิง FA จำลองทั้งหมด
jest.mock("@/lib/flowaccount", () => ({
  ...jest.requireActual("@/lib/flowaccount"),
  faContactId: jest.fn(),
  flowAccount: jest.fn(),
  shareLink: jest.fn(),
}));
// แจ้งเตือน LINE เทสแยกไว้ใน tests/line.test.ts แล้ว ที่นี่จำลองไว้ ไม่ให้ไปคิวรี่ DB / ส่ง LINE
jest.mock("@/lib/line", () => ({ notifyQuotationCreated: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findEstimate = prisma.price_estimate.findUnique as jest.Mock;
const findProducts = prisma.product.findMany as jest.Mock;
const createQuotation = prisma.quotation.create as jest.Mock;
const updateQuotation = prisma.quotation.update as jest.Mock;
const deleteQuotation = prisma.quotation.delete as jest.Mock;
const faContactIdMock = faContactId as jest.Mock;
const flowAccountMock = flowAccount as jest.Mock;
const shareLinkMock = shareLink as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
// ใบประเมิน 46 ของลูกค้า "ทิง นอง" ติด 1 ชุด ยังไม่มีใบเสนอราคา
const ESTIMATE = {
  estimate_id: 46,
  customer_id: 1,
  set_count: 1,
  details: {},
  quotation: null,
  customer: { customer_id: 1, full_name: "ทิง นอง", phone: "0888888888", address: "กรุงเทพฯ", email: null, details: {} },
};

// สินค้าในตาราง product (ราคาจริงจาก DB)
const PRODUCTS = [
  { product_id: 14, name: "BK-201 ผ้าม่านกันแสงลายลินินสีขาว", base_price: 1750, price_unit: "ตร.ม.", details: null },
  { product_id: 94, name: "RL-02 รางม่านอลูมิเนียม", base_price: 950, price_unit: "เมตร", details: null },
];

// สิ่งที่หน้าเว็บส่งมา: ผ้า 1 × 1 ม. ห้องนอน + ราง 2 ม. → 1,750 + 1,900 = 3,650
const BODY = {
  estimate_id: 46,
  project_name: "บ้านคุณทิง",
  set_count: 1, // จำนวนชุด (ฟอร์มส่งมาทุกครั้ง)
  items: [
    { product_id: 14, width: 1, height: 1, quantity: 1, room_name: "ห้องนอน" },
    { product_id: 94, width: 2, height: null, quantity: 1, room_name: null },
  ],
};

// FA รับใบแล้วตอบเลขเอกสารกลับมา
const FA_OK = { status: 200, data: { status: true, data: { recordId: 45054971, documentSerial: "QT202612140002" } } };

// ยิง POST /api/admin/quotations แล้วได้ { status, data }
async function callPost(body: unknown) {
  const request = new Request("http://localhost/api/admin/quotations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await POST(request);
  return { status: response.status, data: await response.json() };
}

// ยิง GET /api/admin/flowaccount/{docType}/{id}/link แล้วได้ response ทั้งก้อน (สำเร็จ = redirect ไม่มี JSON)
async function callLink(docType: string, id: string) {
  const request = new Request(`http://localhost/api/admin/flowaccount/${docType}/${id}/link`);
  return getLink(request, { params: Promise.resolve({ docType, id }) });
}

beforeEach(() => {
  jest.clearAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2 });     // login อยู่
  findEstimate.mockResolvedValue(ESTIMATE);               // เจอใบประเมิน
  findProducts.mockResolvedValue(PRODUCTS);               // เจอสินค้าครบ
  faContactIdMock.mockResolvedValue(123);                 // รายชื่อลูกค้าใน FA = 123
  createQuotation.mockResolvedValue({ quotation_id: 30 }); // บันทึกได้ใบที่ 30
  flowAccountMock.mockResolvedValue(FA_OK);               // FA รับใบ
  updateQuotation.mockResolvedValue({});
  deleteQuotation.mockResolvedValue({});
});

// เทสในไฟล์นี้ = UC 12 ทำใบเสนอราคา (แอดมิน) · เลข 01–21 · ส่วน 22 ขึ้นไปอยู่ใน quotation.test.ts
const UC12 = { code: "UC12", ref: "UC 12", verified: true };

// ============================================================
// บล็อก 2: สร้างใบเสนอราคาสำเร็จ
// ============================================================
describe("สร้างใบเสนอราคา: สำเร็จ", () => {
  testCase(UC12, {
    no: "01",
    category: "Quotation",
    scenario: "ข้อมูลครบ → สร้างใบเสนอราคาสำเร็จ",
    prerequisites: "login อยู่ (admin_id 2) · ใบประเมิน 46 ยังไม่มีใบเสนอราคา · สินค้า 14, 94 มีใน DB",
    data: "ผ้า 14 (1 × 1 ม. ห้องนอน) + ราง 94 (2 ม.)",
    steps: ["POST /api/admin/quotations", "ตรวจ status และ body"],
    expected: "201 { quotation: { quotation_id: 30 } }",
  }, async () => {
    const { status, data } = await callPost(BODY);
    expect(status).toBe(201);
    expect(data).toEqual({ quotation: { quotation_id: 30 } });
  });

  testCase(UC12, {
    no: "02",
    category: "Pricing",
    scenario: "ยอดที่บันทึกคิดจากราคาใน DB",
    prerequisites: "เหมือน TC-UC12-01 · ผ้า ฿1,750/ตร.ม. · ราง ฿950/ม.",
    data: "ผ้า 1 × 1 ม. + ราง 2 ม.",
    steps: ["POST /api/admin/quotations", "ตรวจยอดที่สั่งบันทึก"],
    expected: "รวม ฿3,650 · มัดจำ ฿1,825 · ผู้จัดทำ admin_id 2",
  }, async () => {
    await callPost(BODY);
    const saved = createQuotation.mock.calls[0][0].data;
    expect(saved.total_amount).toBe(3650);
    expect(saved.deposit_amount).toBe(1825);
    expect(saved.admin_id).toBe(2); // ผู้จัดทำ = แอดมินที่ login อยู่
  });

  testCase(UC12, {
    no: "03",
    category: "Quotation",
    scenario: "บันทึกรายการสินค้าพร้อมราคาต่อหน่วยจาก DB และชื่อห้อง",
    prerequisites: "เหมือน TC-UC12-01",
    data: "ผ้า 14 ห้องนอน + ราง 94 ไม่ระบุห้อง",
    steps: ["POST /api/admin/quotations", "ตรวจแถว quotation_item ที่สั่งบันทึก"],
    expected: "2 แถว: ผ้า ฿1,750 ห้องนอน · ราง ฿950 ไม่มีห้อง",
  }, async () => {
    await callPost(BODY);
    const rows = createQuotation.mock.calls[0][0].data.quotation_item.create;
    expect(rows).toEqual([
      { product_id: 14, width: 1, height: 1, quantity: 1, unit_price: 1750, room_name: "ห้องนอน" },
      { product_id: 94, width: 2, height: null, quantity: 1, unit_price: 950, room_name: null },
    ]);
  });

  testCase(UC12, {
    no: "04",
    category: "Quotation",
    scenario: "เก็บสำเนาข้อมูลลูกค้าพร้อม id รายชื่อใน FlowAccount",
    prerequisites: "เหมือน TC-UC12-01 · รายชื่อลูกค้าใน FA = 123",
    data: "ลูกค้า \"ทิง นอง\", project_name \"บ้านคุณทิง\"",
    steps: ["POST /api/admin/quotations", "ตรวจ details ที่สั่งบันทึก"],
    expected: "details.customer.name = \"ทิง นอง\", fa_contact_id = 123, project_name = \"บ้านคุณทิง\"",
  }, async () => {
    await callPost(BODY);
    const details = createQuotation.mock.calls[0][0].data.details;
    expect(details.customer.name).toBe("ทิง นอง");
    expect(details.customer.fa_contact_id).toBe(123);
    expect(details.project_name).toBe("บ้านคุณทิง");
  });

  testCase(UC12, {
    no: "05",
    category: "Integration (FlowAccount)",
    scenario: "ส่งใบเสนอราคาเข้า FlowAccount แบบราคารวม VAT",
    prerequisites: "เหมือน TC-UC12-01",
    data: "ใบ 30 ยอด ฿3,650",
    steps: ["POST /api/admin/quotations", "ตรวจคำขอที่ส่ง FA"],
    expected: "POST /quotations 1 ครั้ง · isVatInclusive · grandTotal 3,650 · reference \"Q30\" · contactId 123 · รายละเอียด \"ห้องนอน: กว้าง 1 × สูง 1 ม. × 1 หน้าต่าง\"",
  }, async () => {
    await callPost(BODY);
    expect(flowAccountMock).toHaveBeenCalledTimes(1);
    const [method, path, faBody] = flowAccountMock.mock.calls[0];
    expect(method).toBe("POST");
    expect(path).toBe("/quotations");
    expect(faBody.isVatInclusive).toBe(true);
    expect(faBody.grandTotal).toBe(3650);
    expect(faBody.reference).toBe("Q30");
    expect(faBody.contactId).toBe(123);
    expect(faBody.items[0].description).toBe("ห้องนอน: กว้าง 1 × สูง 1 ม. × 1 หน้าต่าง");
  });

  testCase(UC12, {
    no: "06",
    category: "Integration (FlowAccount)",
    scenario: "FA รับแล้ว → เก็บเลขเอกสาร FA ลงใบเสนอราคา",
    prerequisites: "เหมือน TC-UC12-01 · FA ตอบเลข QT202612140002",
    data: "ใบ 30",
    steps: ["POST /api/admin/quotations", "ตรวจคำสั่งอัปเดตใบ 30"],
    expected: "บันทึก flowaccount_record_id 45054971 และ flowaccount_serial \"QT202612140002\"",
  }, async () => {
    await callPost(BODY);
    expect(updateQuotation).toHaveBeenCalledWith({
      where: { quotation_id: 30 },
      data: { flowaccount_record_id: BigInt(45054971), flowaccount_serial: "QT202612140002" },
    });
  });

  testCase(UC12, {
    no: "07",
    category: "Security",
    scenario: "แนบราคามาเอง → ไม่สนใจ ใช้ราคาจาก DB",
    prerequisites: "เหมือน TC-UC12-01",
    data: "ทุกรายการแนบ unit_price: 1",
    steps: ["POST /api/admin/quotations", "ตรวจยอดที่สั่งบันทึก"],
    expected: "รวม ฿3,650 (ไม่ใช่ ฿2)",
  }, async () => {
    const cheat = { ...BODY, items: BODY.items.map((item) => ({ ...item, unit_price: 1 })) };
    await callPost(cheat);
    expect(createQuotation.mock.calls[0][0].data.total_amount).toBe(3650);
  });
});

// ============================================================
// บล็อก 3: ไม่ผ่าน (ต้องไม่บันทึกอะไรเลย)
// ============================================================
describe("สร้างใบเสนอราคา: ไม่ผ่าน", () => {
  testCase(UC12, {
    no: "08",
    category: "Authorization",
    scenario: "ไม่ได้ login → 401",
    prerequisites: "ไม่ได้ login",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status", "ตรวจว่าไม่บันทึก"],
    expected: "401 และไม่บันทึก",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callPost(BODY);
    expect(status).toBe(401);
    expect(createQuotation).not.toHaveBeenCalled();
  });

  testCase(UC12, {
    no: "09",
    category: "Validation",
    scenario: "ไม่มีรายการสินค้า → 400",
    prerequisites: "login อยู่",
    data: "estimate_id 46, items: []",
    steps: ["POST /api/admin/quotations", "ตรวจ status และข้อความ", "ตรวจว่าไม่บันทึก"],
    expected: "400 \"ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ\" และไม่บันทึก",
  }, async () => {
    const { status, data } = await callPost({ estimate_id: 46, set_count: 1, items: [] });
    expect(status).toBe(400);
    expect(data.error).toBe("ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ");
    expect(createQuotation).not.toHaveBeenCalled();
  });

  testCase(UC12, {
    no: "10",
    category: "Error Handling",
    scenario: "ไม่พบใบประเมิน → 404",
    prerequisites: "login อยู่ · ไม่มีใบประเมิน 46",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status"],
    expected: "404",
  }, async () => {
    findEstimate.mockResolvedValue(null);
    const { status } = await callPost(BODY);
    expect(status).toBe(404);
  });

  testCase(UC12, {
    no: "11",
    category: "Business Logic",
    scenario: "ใบประเมินนี้มีใบเสนอราคาแล้ว → 409",
    prerequisites: "login อยู่ · ใบประเมิน 46 มีใบเสนอราคา 29 แล้ว",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status", "ตรวจว่าไม่บันทึก"],
    expected: "409 และไม่บันทึกใบใหม่",
  }, async () => {
    findEstimate.mockResolvedValue({ ...ESTIMATE, quotation: { quotation_id: 29 } });
    const { status } = await callPost(BODY);
    expect(status).toBe(409);
    expect(createQuotation).not.toHaveBeenCalled();
  });

  testCase(UC12, {
    no: "12",
    category: "Validation",
    scenario: "ลูกค้ายังไม่มีชื่อ → 400",
    prerequisites: "login อยู่ · ลูกค้าของใบ 46 ไม่มี full_name",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status"],
    expected: "400",
  }, async () => {
    findEstimate.mockResolvedValue({ ...ESTIMATE, customer: { ...ESTIMATE.customer, full_name: null } });
    const { status } = await callPost(BODY);
    expect(status).toBe(400);
  });

  testCase(UC12, {
    no: "13",
    category: "Validation",
    scenario: "สินค้าบางตัวไม่มีใน DB (ถูกลบไปแล้ว) → 400",
    prerequisites: "login อยู่ · DB มีแค่สินค้า 14 (ไม่มี 94)",
    data: "ผ้า 14 + ราง 94",
    steps: ["POST /api/admin/quotations", "ตรวจ status และข้อความ"],
    expected: "400 \"ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่\"",
  }, async () => {
    findProducts.mockResolvedValue([PRODUCTS[0]]);
    const { status, data } = await callPost(BODY);
    expect(status).toBe(400);
    expect(data.error).toBe("ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่");
  });

  testCase(UC12, {
    no: "14",
    category: "Validation",
    scenario: "ผ้าม่านไม่กรอกสูง → 400 ขอขนาดให้ครบ",
    prerequisites: "login อยู่",
    data: "ผ้า 14 กว้าง 1, สูง null",
    steps: ["POST /api/admin/quotations", "ตรวจ status และข้อความ", "ตรวจว่าไม่บันทึก"],
    expected: "400 ข้อความมี \"กรุณากรอกขนาดให้ครบ\" และไม่บันทึก",
  }, async () => {
    const noHeight = { ...BODY, items: [{ ...BODY.items[0], height: null }] };
    const { status, data } = await callPost(noHeight);
    expect(status).toBe(400);
    expect(data.error).toContain("กรุณากรอกขนาดให้ครบ");
    expect(createQuotation).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: FA ไม่รับ → ลบใบที่เพิ่งบันทึก ให้กดใหม่ได้ (ไม่ค้างเป็น 409)
// ============================================================
describe("สร้างใบเสนอราคา: FlowAccount ไม่รับ", () => {
  testCase(UC12, {
    no: "15",
    category: "Integration (FlowAccount)",
    scenario: "FA ตอบ error → 502 และลบใบที่เพิ่งบันทึกทิ้ง",
    prerequisites: "login อยู่ · FA ตอบ 400",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status", "ตรวจการลบใบ 30"],
    expected: "502 · ลบใบ 30 · ไม่บันทึกเลขเอกสาร FA",
  }, async () => {
    flowAccountMock.mockResolvedValue({ status: 400, data: { status: false } });
    const { status } = await callPost(BODY);
    expect(status).toBe(502);
    expect(deleteQuotation).toHaveBeenCalledWith({ where: { quotation_id: 30 } });
    expect(updateQuotation).not.toHaveBeenCalled();
  });

  testCase(UC12, {
    no: "16",
    category: "Integration (FlowAccount)",
    scenario: "ขอ token ไม่ได้ / เน็ตหลุด → 502 และลบใบที่เพิ่งบันทึกทิ้ง",
    prerequisites: "login อยู่ · เรียก FA แล้ว throw error",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status", "ตรวจการลบใบ 30"],
    expected: "502 และลบใบ 30",
  }, async () => {
    flowAccountMock.mockRejectedValue(new Error("ขอ token FlowAccount ไม่สำเร็จ"));
    const { status } = await callPost(BODY);
    expect(status).toBe(502);
    expect(deleteQuotation).toHaveBeenCalledWith({ where: { quotation_id: 30 } });
  });

  testCase(UC12, {
    no: "17",
    category: "Integration (FlowAccount)",
    scenario: "สร้างรายชื่อลูกค้าใน FA ไม่ได้ → ยังออกใบได้ แค่ไม่ผูกรายชื่อ",
    prerequisites: "login อยู่ · faContactId คืน null",
    data: "ข้อมูลครบเหมือน TC-UC12-01",
    steps: ["POST /api/admin/quotations", "ตรวจ status", "ตรวจ contactId ที่ส่ง FA"],
    expected: "201 และไม่ส่ง contactId",
  }, async () => {
    faContactIdMock.mockResolvedValue(null);
    const { status } = await callPost(BODY);
    expect(status).toBe(201);
    expect(flowAccountMock.mock.calls[0][2].contactId).toBeUndefined();
  });
});

// ============================================================
// บล็อก 5: ปุ่ม "ดู" เอกสารใน FA
// ============================================================
describe("ปุ่มดูเอกสาร FA", () => {
  testCase(UC12, {
    no: "18",
    category: "Integration (FlowAccount)",
    scenario: "กดดูเอกสาร → พาไปหน้าเอกสาร FA",
    prerequisites: "login อยู่ · FA ให้ลิงก์ https://share.flowaccount.com/abc",
    data: "docType=quotations, id=45054971",
    steps: ["GET /api/admin/flowaccount/quotations/45054971/link", "ตรวจ status และปลายทาง"],
    expected: "307 redirect ไป https://share.flowaccount.com/abc",
  }, async () => {
    shareLinkMock.mockResolvedValue("https://share.flowaccount.com/abc");
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://share.flowaccount.com/abc");
    expect(shareLinkMock).toHaveBeenCalledWith("quotations", 45054971);
  });

  testCase(UC12, {
    no: "19",
    category: "Authorization",
    scenario: "ไม่ได้ login → 401 และไม่ขอลิงก์จาก FA",
    prerequisites: "ไม่ได้ login",
    data: "docType=quotations, id=45054971",
    steps: ["GET .../link", "ตรวจ status", "ตรวจว่าไม่เรียก FA"],
    expected: "401 และไม่ขอลิงก์",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(401);
    expect(shareLinkMock).not.toHaveBeenCalled();
  });

  testCase(UC12, {
    no: "20",
    category: "Validation",
    scenario: "ชนิดเอกสารไม่มีจริง → 404",
    prerequisites: "login อยู่",
    data: "docType=abc, id=1",
    steps: ["GET /api/admin/flowaccount/abc/1/link", "ตรวจ status"],
    expected: "404",
  }, async () => {
    const response = await callLink("abc", "1");
    expect(response.status).toBe(404);
  });

  testCase(UC12, {
    no: "21",
    category: "Integration (FlowAccount)",
    scenario: "FA ไม่ให้ลิงก์ → 502",
    prerequisites: "login อยู่ · shareLink คืน null",
    data: "docType=quotations, id=45054971",
    steps: ["GET .../link", "ตรวจ status"],
    expected: "502",
  }, async () => {
    shareLinkMock.mockResolvedValue(null);
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(502);
  });
});
