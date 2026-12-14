// ทดสอบ API สร้างใบเสนอราคา (app/api/admin/quotations/route.ts) + ปุ่ม "ดู" เอกสาร FA (app/api/admin/flowaccount/[docType]/[id]/link/route.ts)
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง และไม่ยิง FlowAccount จริง: จำลอง getSession, prisma และ lib/flowaccount ด้วย jest.fn()
import { POST } from "@/app/api/admin/quotations/route";
import { GET as getLink } from "@/app/api/admin/flowaccount/[docType]/[id]/link/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { faContactId, flowAccount, shareLink } from "@/lib/flowaccount";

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

// ============================================================
// บล็อก 2: สร้างใบเสนอราคาสำเร็จ
// ============================================================
describe("สร้างใบเสนอราคา: สำเร็จ", () => {
  test("TC-QA01 ข้อมูลครบ → 201 ได้เลขใบ 30", async () => {
    const { status, data } = await callPost(BODY);
    expect(status).toBe(201);
    expect(data).toEqual({ quotation: { quotation_id: 30 } });
  });

  test("TC-QA02 ยอดที่บันทึกคิดจากราคาใน DB: รวม 3,650 · มัดจำ 1,825", async () => {
    await callPost(BODY);
    const saved = createQuotation.mock.calls[0][0].data;
    expect(saved.total_amount).toBe(3650);
    expect(saved.deposit_amount).toBe(1825);
    expect(saved.admin_id).toBe(2); // ผู้จัดทำ = แอดมินที่ login อยู่
  });

  test("TC-QA03 บันทึกสินค้า 2 แถว พร้อมราคาต่อหน่วยจาก DB และชื่อห้อง", async () => {
    await callPost(BODY);
    const rows = createQuotation.mock.calls[0][0].data.quotation_item.create;
    expect(rows).toEqual([
      { product_id: 14, width: 1, height: 1, quantity: 1, unit_price: 1750, room_name: "ห้องนอน" },
      { product_id: 94, width: 2, height: null, quantity: 1, unit_price: 950, room_name: null },
    ]);
  });

  test("TC-QA04 เก็บสำเนาลูกค้าพร้อม id รายชื่อใน FA (123)", async () => {
    await callPost(BODY);
    const details = createQuotation.mock.calls[0][0].data.details;
    expect(details.customer.name).toBe("ทิง นอง");
    expect(details.customer.fa_contact_id).toBe(123);
    expect(details.project_name).toBe("บ้านคุณทิง");
  });

  test("TC-QA05 ส่ง FA แบบรวม VAT ยอด 3,650 อ้างอิง Q30 และบอก id รายชื่อลูกค้า", async () => {
    await callPost(BODY);
    expect(flowAccountMock).toHaveBeenCalledTimes(1);
    const [method, path, faBody] = flowAccountMock.mock.calls[0];
    expect(method).toBe("POST");
    expect(path).toBe("/quotations");
    expect(faBody.isVatInclusive).toBe(true);
    expect(faBody.grandTotal).toBe(3650);
    expect(faBody.reference).toBe("Q30");
    expect(faBody.contactId).toBe(123);
    expect(faBody.items[0].description).toBe("ห้องนอน: 1 ม. x 1 ม. x 1 หน้าต่าง");
  });

  test("TC-QA06 FA รับแล้ว → เก็บเลขเอกสาร FA ลงใบ 30", async () => {
    await callPost(BODY);
    expect(updateQuotation).toHaveBeenCalledWith({
      where: { quotation_id: 30 },
      data: { flowaccount_record_id: BigInt(45054971), flowaccount_serial: "QT202612140002" },
    });
  });

  test("TC-QA07 แนบราคามาเอง (unit_price: 1) → ไม่สนใจ ใช้ราคาจาก DB", async () => {
    const cheat = { ...BODY, items: BODY.items.map((item) => ({ ...item, unit_price: 1 })) };
    await callPost(cheat);
    expect(createQuotation.mock.calls[0][0].data.total_amount).toBe(3650);
  });
});

// ============================================================
// บล็อก 3: ไม่ผ่าน (ต้องไม่บันทึกอะไรเลย)
// ============================================================
describe("สร้างใบเสนอราคา: ไม่ผ่าน", () => {
  test("TC-QA08 ไม่ได้ login → 401", async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callPost(BODY);
    expect(status).toBe(401);
    expect(createQuotation).not.toHaveBeenCalled();
  });

  test("TC-QA09 ไม่มีรายการสินค้า → 400", async () => {
    const { status, data } = await callPost({ estimate_id: 46, items: [] });
    expect(status).toBe(400);
    expect(data.error).toBe("ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ");
    expect(createQuotation).not.toHaveBeenCalled();
  });

  test("TC-QA10 ไม่พบใบประเมิน → 404", async () => {
    findEstimate.mockResolvedValue(null);
    const { status } = await callPost(BODY);
    expect(status).toBe(404);
  });

  test("TC-QA11 ใบประเมินนี้มีใบเสนอราคาแล้ว → 409", async () => {
    findEstimate.mockResolvedValue({ ...ESTIMATE, quotation: { quotation_id: 29 } });
    const { status } = await callPost(BODY);
    expect(status).toBe(409);
    expect(createQuotation).not.toHaveBeenCalled();
  });

  test("TC-QA12 ลูกค้ายังไม่มีชื่อ → 400", async () => {
    findEstimate.mockResolvedValue({ ...ESTIMATE, customer: { ...ESTIMATE.customer, full_name: null } });
    const { status } = await callPost(BODY);
    expect(status).toBe(400);
  });

  test("TC-QA13 สินค้าบางตัวไม่มีใน DB (ถูกลบไปแล้ว) → 400", async () => {
    findProducts.mockResolvedValue([PRODUCTS[0]]);
    const { status, data } = await callPost(BODY);
    expect(status).toBe(400);
    expect(data.error).toBe("ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่");
  });

  test("TC-QA14 ผ้าม่านไม่กรอกสูง → 400 ขอขนาดให้ครบ", async () => {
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
  test("TC-QA15 FA ตอบ error → 502 และลบใบ 30 ทิ้ง", async () => {
    flowAccountMock.mockResolvedValue({ status: 400, data: { status: false } });
    const { status } = await callPost(BODY);
    expect(status).toBe(502);
    expect(deleteQuotation).toHaveBeenCalledWith({ where: { quotation_id: 30 } });
    expect(updateQuotation).not.toHaveBeenCalled();
  });

  test("TC-QA16 ขอ token ไม่ได้ / เน็ตหลุด (throw) → 502 และลบใบ 30 ทิ้ง", async () => {
    flowAccountMock.mockRejectedValue(new Error("ขอ token FlowAccount ไม่สำเร็จ"));
    const { status } = await callPost(BODY);
    expect(status).toBe(502);
    expect(deleteQuotation).toHaveBeenCalledWith({ where: { quotation_id: 30 } });
  });

  test("TC-QA17 สร้างรายชื่อใน FA ไม่ได้ (null) → ยังออกใบได้ แค่ไม่ผูกรายชื่อ", async () => {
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
  test("TC-QA18 login อยู่ + ได้ลิงก์ → พาไปหน้าเอกสาร FA (redirect)", async () => {
    shareLinkMock.mockResolvedValue("https://share.flowaccount.com/abc");
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://share.flowaccount.com/abc");
    expect(shareLinkMock).toHaveBeenCalledWith("quotations", 45054971);
  });

  test("TC-QA19 ไม่ได้ login → 401 และไม่ขอลิงก์จาก FA", async () => {
    getSessionMock.mockResolvedValue(null);
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(401);
    expect(shareLinkMock).not.toHaveBeenCalled();
  });

  test("TC-QA20 ชนิดเอกสารมั่ว (abc) → 404", async () => {
    const response = await callLink("abc", "1");
    expect(response.status).toBe(404);
  });

  test("TC-QA21 FA ไม่ให้ลิงก์ → 502", async () => {
    shareLinkMock.mockResolvedValue(null);
    const response = await callLink("quotations", "45054971");
    expect(response.status).toBe(502);
  });
});
