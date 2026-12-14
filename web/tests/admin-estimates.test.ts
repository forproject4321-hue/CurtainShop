// ทดสอบ API เปลี่ยนสถานะการติดต่อของใบประเมินราคา (app/api/admin/estimates/[id]/contacted/route.ts)  รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง getSession (login อยู่ไหม) และ prisma.price_estimate.updateMany
//   + ทดสอบ stageOf (แบ่งขั้นตอนใบประเมิน) ใน lib/estimates.ts
import { PATCH } from "@/app/api/admin/estimates/[id]/contacted/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { stageOf } from "@/lib/estimates";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: { price_estimate: { updateMany: jest.fn() } },
}));

const getSessionMock = getSession as jest.Mock;
const updateMany = prisma.price_estimate.updateMany as jest.Mock;

// ============================================================
// บล็อก 1: ตัวช่วย
// ============================================================
// ยิง PATCH /api/admin/estimates/{id}/contacted แล้วได้ { status, data }
async function callPatch(id: string, body: string) {
  const request = new Request(`http://localhost/api/admin/estimates/${id}/contacted`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body,
  });
  const response = await PATCH(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.clearAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2 }); // ค่าเริ่มต้น: login อยู่
  updateMany.mockResolvedValue({ count: 1 });         // ค่าเริ่มต้น: พบใบประเมินและแก้สำเร็จ
});

// เทสในไฟล์นี้ = แอดมินจัดการใบประเมินราคา
//   TODO: ยังไม่ได้เทียบเลข UC กับเล่ม → เปิดเล่มหา UC "ดู/จัดการใบประเมินราคา" แล้วแก้ code + ref + verified: true
const ESTIMATE_UC = { code: "EST", ref: "UC ?", verified: false };

// ============================================================
// บล็อก 2: สำเร็จ
// ============================================================
describe("เปลี่ยนสถานะการติดต่อ", () => {
  testCase(ESTIMATE_UC, {
    no: "01",
    category: "Estimate Management",
    scenario: "กดติดต่อแล้ว → บันทึก is_contacted = true",
    prerequisites: "login อยู่ (admin_id 2) · มีใบประเมิน 39",
    data: "id=39, { is_contacted: true }",
    steps: ["PATCH /api/admin/estimates/39/contacted", "ตรวจ status และ body", "ตรวจคำสั่งบันทึก"],
    expected: "200 { estimate: { estimate_id: 39, is_contacted: true } } และบันทึกลงใบ 39",
  }, async () => {
    const { status, data } = await callPatch("39", JSON.stringify({ is_contacted: true }));
    expect(status).toBe(200);
    expect(data).toEqual({ estimate: { estimate_id: 39, is_contacted: true } });
    expect(updateMany).toHaveBeenCalledWith({ where: { estimate_id: 39 }, data: { is_contacted: true } });
  });

  testCase(ESTIMATE_UC, {
    no: "02",
    category: "Estimate Management",
    scenario: "เปลี่ยนกลับเป็นยังไม่ได้ติดต่อได้",
    prerequisites: "login อยู่ · มีใบประเมิน 39",
    data: "id=39, { is_contacted: false }",
    steps: ["PATCH /api/admin/estimates/39/contacted", "ตรวจ status", "ตรวจคำสั่งบันทึก"],
    expected: "200 และบันทึก is_contacted = false",
  }, async () => {
    const { status } = await callPatch("39", JSON.stringify({ is_contacted: false }));
    expect(status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith({ where: { estimate_id: 39 }, data: { is_contacted: false } });
  });
});

// ============================================================
// บล็อก 3: ไม่ผ่าน
// ============================================================
describe("ไม่ผ่าน", () => {
  testCase(ESTIMATE_UC, {
    no: "03",
    category: "Authorization",
    scenario: "ไม่ได้ login → 401 และไม่แก้ฐานข้อมูล",
    prerequisites: "ไม่ได้ login",
    data: "id=39, { is_contacted: true }",
    steps: ["PATCH /api/admin/estimates/39/contacted", "ตรวจ status", "ตรวจว่าไม่บันทึก"],
    expected: "401 และไม่แก้ฐานข้อมูล",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callPatch("39", JSON.stringify({ is_contacted: true }));
    expect(status).toBe(401);
    expect(updateMany).not.toHaveBeenCalled();
  });

  testCaseEach(ESTIMATE_UC, ["abc", "0", "-1", "1.5"], {
    no: "04",
    category: "Validation",
    scenario: "รหัสใบประเมินไม่ถูกต้อง → 400",
    prerequisites: "login อยู่",
    data: "id = \"abc\", \"0\", \"-1\", \"1.5\"",
    steps: ["PATCH ด้วย id แต่ละค่า", "ตรวจ status และข้อความ", "ตรวจว่าไม่บันทึก"],
    expected: "400 \"รหัสใบประเมินไม่ถูกต้อง\" ทุกค่า และไม่แก้ฐานข้อมูล",
  }, async (id) => {
    const { status, data } = await callPatch(id, JSON.stringify({ is_contacted: true }));
    expect(status).toBe(400);
    expect(data.error).toBe("รหัสใบประเมินไม่ถูกต้อง");
    expect(updateMany).not.toHaveBeenCalled();
  });

  testCase(ESTIMATE_UC, {
    no: "05",
    category: "Validation",
    scenario: "is_contacted ไม่ใช่ true/false → 400",
    prerequisites: "login อยู่",
    data: "id=39, { is_contacted: \"yes\" }",
    steps: ["PATCH /api/admin/estimates/39/contacted", "ตรวจ status และข้อความ"],
    expected: "400 \"ต้องระบุสถานะการติดต่อ\"",
  }, async () => {
    const { status, data } = await callPatch("39", JSON.stringify({ is_contacted: "yes" }));
    expect(status).toBe(400);
    expect(data.error).toBe("ต้องระบุสถานะการติดต่อ");
  });

  testCase(ESTIMATE_UC, {
    no: "06",
    category: "Error Handling",
    scenario: "body ไม่ใช่ JSON → 400 ไม่ใช่ 500",
    prerequisites: "login อยู่",
    data: "body = \"abc\"",
    steps: ["PATCH /api/admin/estimates/39/contacted", "ตรวจ status"],
    expected: "400 (server ไม่พัง)",
  }, async () => {
    const { status } = await callPatch("39", "abc");
    expect(status).toBe(400);
  });

  testCase(ESTIMATE_UC, {
    no: "07",
    category: "Error Handling",
    scenario: "ไม่พบใบประเมินนี้ → 404",
    prerequisites: "login อยู่ · ไม่มีใบประเมิน 999999",
    data: "id=999999, { is_contacted: true }",
    steps: ["PATCH /api/admin/estimates/999999/contacted", "ตรวจ status และข้อความ"],
    expected: "404 \"ไม่พบใบประเมินราคา\"",
  }, async () => {
    updateMany.mockResolvedValue({ count: 0 });
    const { status, data } = await callPatch("999999", JSON.stringify({ is_contacted: true }));
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบประเมินราคา");
  });
});

// ============================================================
// บล็อก 4: ขั้นตอนของใบประเมิน (ตาม Activity Diagram)
// ============================================================
describe("stageOf", () => {
  testCase(ESTIMATE_UC, {
    no: "08",
    category: "Business Logic",
    scenario: "ยังไม่ติดต่อ + ยังไม่มีใบเสนอราคา → ใบใหม่",
    prerequisites: "-",
    data: "{ quotation_id: null, is_contacted: false }",
    steps: ["เรียก stageOf()", "ตรวจขั้นตอนที่ได้"],
    expected: "\"new\"",
  }, () => {
    expect(stageOf({ quotation_id: null, is_contacted: false })).toBe("new");
  });

  testCase(ESTIMATE_UC, {
    no: "09",
    category: "Business Logic",
    scenario: "ติดต่อแล้ว + ยังไม่มีใบเสนอราคา → ติดต่อแล้ว",
    prerequisites: "-",
    data: "{ quotation_id: null, is_contacted: true }",
    steps: ["เรียก stageOf()", "ตรวจขั้นตอนที่ได้"],
    expected: "\"contacted\"",
  }, () => {
    expect(stageOf({ quotation_id: null, is_contacted: true })).toBe("contacted");
  });

  testCase(ESTIMATE_UC, {
    no: "10",
    category: "Business Logic",
    scenario: "มีใบเสนอราคาแล้ว → ทำใบเสนอราคาแล้ว ไม่ว่าสถานะติดต่อเป็นอะไร",
    prerequisites: "-",
    data: "{ quotation_id: 5, is_contacted: false } และ { quotation_id: 5, is_contacted: true }",
    steps: ["เรียก stageOf() ทั้ง 2 แบบ", "ตรวจขั้นตอนที่ได้"],
    expected: "\"quoted\" ทั้ง 2 แบบ",
  }, () => {
    expect(stageOf({ quotation_id: 5, is_contacted: false })).toBe("quoted");
    expect(stageOf({ quotation_id: 5, is_contacted: true })).toBe("quoted");
  });
});
