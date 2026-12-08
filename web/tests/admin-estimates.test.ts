// ทดสอบ API เปลี่ยนสถานะการติดต่อของใบประเมินราคา (app/api/admin/estimates/[id]/contacted/route.ts)  รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง getSession (login อยู่ไหม) และ prisma.price_estimate.updateMany
//   + ทดสอบ stageOf (แบ่งขั้นตอนใบประเมิน) ใน lib/estimates.ts
import { PATCH } from "@/app/api/admin/estimates/[id]/contacted/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { stageOf } from "@/lib/estimates";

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

// ============================================================
// บล็อก 2: สำเร็จ
// ============================================================
describe("เปลี่ยนสถานะการติดต่อ", () => {
  test("TC-E01 ใบประเมิน 39 → ติดต่อแล้ว → 200 และบันทึก is_contacted = true", async () => {
    const { status, data } = await callPatch("39", JSON.stringify({ is_contacted: true }));
    expect(status).toBe(200);
    expect(data).toEqual({ estimate: { estimate_id: 39, is_contacted: true } });
    expect(updateMany).toHaveBeenCalledWith({ where: { estimate_id: 39 }, data: { is_contacted: true } });
  });

  test("TC-E02 เปลี่ยนกลับเป็นยังไม่ได้ติดต่อ (false) ได้", async () => {
    const { status } = await callPatch("39", JSON.stringify({ is_contacted: false }));
    expect(status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith({ where: { estimate_id: 39 }, data: { is_contacted: false } });
  });
});

// ============================================================
// บล็อก 3: ไม่ผ่าน
// ============================================================
describe("ไม่ผ่าน", () => {
  test("TC-E03 ไม่ได้ login → 401 และไม่แก้ฐานข้อมูล", async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callPatch("39", JSON.stringify({ is_contacted: true }));
    expect(status).toBe(401);
    expect(updateMany).not.toHaveBeenCalled();
  });

  test.each(["abc", "0", "-1", "1.5"])("TC-E04 รหัสใบประเมิน \"%s\" ไม่ถูกต้อง → 400", async (id) => {
    const { status, data } = await callPatch(id, JSON.stringify({ is_contacted: true }));
    expect(status).toBe(400);
    expect(data.error).toBe("รหัสใบประเมินไม่ถูกต้อง");
    expect(updateMany).not.toHaveBeenCalled();
  });

  test("TC-E05 is_contacted ไม่ใช่ true/false (เช่น \"yes\") → 400", async () => {
    const { status, data } = await callPatch("39", JSON.stringify({ is_contacted: "yes" }));
    expect(status).toBe(400);
    expect(data.error).toBe("ต้องระบุสถานะการติดต่อ");
  });

  test("TC-E06 body ไม่ใช่ JSON → 400 ไม่ใช่ 500", async () => {
    const { status } = await callPatch("39", "abc");
    expect(status).toBe(400);
  });

  test("TC-E07 ไม่พบใบประเมินนี้ → 404", async () => {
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
  test("TC-E08 ยังไม่ติดต่อ + ยังไม่มีใบเสนอราคา → new", () => {
    expect(stageOf({ quotation_id: null, is_contacted: false })).toBe("new");
  });

  test("TC-E09 ติดต่อแล้ว + ยังไม่มีใบเสนอราคา → contacted", () => {
    expect(stageOf({ quotation_id: null, is_contacted: true })).toBe("contacted");
  });

  test("TC-E10 มีใบเสนอราคาแล้ว → quoted ไม่ว่าสถานะติดต่อเป็นอะไร", () => {
    expect(stageOf({ quotation_id: 5, is_contacted: false })).toBe("quoted");
    expect(stageOf({ quotation_id: 5, is_contacted: true })).toBe("quoted");
  });
});
