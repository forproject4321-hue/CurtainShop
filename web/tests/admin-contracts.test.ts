// ทดสอบ API ใบสัญญาซื้อขายฝั่งแอดมิน
//   POST /api/admin/contracts               ส่งใบสัญญา (แนบ PDF)       app/api/admin/contracts/route.ts
//   POST /api/admin/contracts/{id}/reject   ให้ลูกค้าเซ็นใหม่         app/api/admin/contracts/[id]/reject/route.ts
//   POST /api/admin/contracts/{id}/confirm  ตรวจผ่าน ยืนยันใบสัญญา    app/api/admin/contracts/[id]/confirm/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่อัปโหลด R2 จริง: จำลอง getSession, prisma, uploadFile
import { POST as sendContract } from "@/app/api/admin/contracts/route";
import { POST as rejectContract } from "@/app/api/admin/contracts/[id]/reject/route";
import { POST as confirmContract } from "@/app/api/admin/contracts/[id]/confirm/route";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { uploadFile } from "@/lib/r2";
import { notifyContractConfirmed } from "@/lib/line";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    quotation: { findUnique: jest.fn() },
    contract: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  },
}));
// แจ้งเตือน LINE เทสแยกไว้ใน tests/line.test.ts แล้ว ที่นี่จำลองไว้ ไม่ให้ไปคิวรี่ DB / ส่ง LINE
jest.mock("@/lib/line", () => ({
  notifyContractSent: jest.fn(),
  notifyContractRejected: jest.fn(),
  notifyContractConfirmed: jest.fn(),
}));
jest.mock("@/lib/r2", () => ({ uploadFile: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findQuotation = prisma.quotation.findUnique as jest.Mock;
const findContract = prisma.contract.findUnique as jest.Mock;
const createContract = prisma.contract.create as jest.Mock;
const updateContract = prisma.contract.update as jest.Mock;
const uploadFileMock = uploadFile as jest.Mock;
const notifyConfirmedMock = notifyContractConfirmed as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
// ใบเสนอราคา 30 ลูกค้าอนุมัติแล้ว ยังไม่มีใบสัญญา
const QUOTATION = { quotation_id: 30, status: "accepted", contract: null };

// ใบสัญญา 5 ลูกค้าเซ็นส่งมาแล้ว รอร้านตรวจ
const CONTRACT = {
  contract_id: 5,
  quotation_id: 30,
  status: "signed",
  file_url: "https://files.example.com/contracts/q30/shop-1.pdf",
  signed_file_url: "https://files.example.com/contracts/q30/signed-1.jpg",
  signed_at: new Date("2026-12-20T10:00:00.000Z"),
  review_note: null,
};

const UPLOADED_URL = "https://files.example.com/contracts/q30/shop-2.pdf";

// ไฟล์ทดสอบ: PDF เล็กๆ / รูป / PDF เกิน 4 MB
function pdfFile(sizeBytes = 100) {
  return new File([new Uint8Array(sizeBytes)], "สัญญา.pdf", { type: "application/pdf" });
}
function imageFile() {
  return new File([new Uint8Array(100)], "สัญญา.jpg", { type: "image/jpeg" });
}

// ยิง POST /api/admin/contracts แบบฟอร์มแนบไฟล์ แล้วได้ { status, data }
async function callSend(quotationId: string, file: File | null) {
  const form = new FormData();
  form.set("quotation_id", quotationId);
  if (file) form.set("file", file);
  const request = new Request("http://localhost/api/admin/contracts", { method: "POST", body: form });
  const response = await sendContract(request);
  return { status: response.status, data: await response.json() };
}

// ยิง POST /api/admin/contracts/{id}/reject แล้วได้ { status, data }
async function callReject(id: string, body: unknown) {
  const request = new Request(`http://localhost/api/admin/contracts/${id}/reject`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await rejectContract(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

// ยิง POST /api/admin/contracts/{id}/confirm (ไม่มี body) แล้วได้ { status, data }
async function callConfirm(id: string) {
  const request = new Request(`http://localhost/api/admin/contracts/${id}/confirm`, { method: "POST" });
  const response = await confirmContract(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.clearAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2 });     // login อยู่
  findQuotation.mockResolvedValue(QUOTATION);
  findContract.mockResolvedValue(CONTRACT);
  createContract.mockResolvedValue({ contract_id: 6 });
  updateContract.mockResolvedValue({});
  uploadFileMock.mockResolvedValue(UPLOADED_URL);
});

// TODO: เทียบเลข UC กับเล่ม (ส่งใบสัญญา / ตรวจใบสัญญา · Use Case 15 ข้อ 3)
const CT = { code: "CT", ref: "UC 15", verified: false };

// ============================================================
// บล็อก 2: ส่งใบสัญญา
// ============================================================
describe("ส่งใบสัญญา", () => {
  testCase(CT, {
    no: "01",
    category: "Contract",
    scenario: "ส่งสำเร็จ → อัปโหลดไฟล์ + สร้างใบสัญญาสถานะเริ่มต้น",
    prerequisites: "login อยู่ · ใบเสนอราคา 30 accepted ยังไม่มีใบสัญญา",
    data: "quotation_id = 30 · file = สัญญา.pdf (100 bytes)",
    steps: ["POST /api/admin/contracts", "ตรวจการอัปโหลดและการบันทึก"],
    expected: "201 { contract_id: 6 } · อัปโหลดชื่อไฟล์ contracts/q30/shop-<เวลา>.pdf · บันทึก file_url ที่ได้",
  }, async () => {
    const { status, data } = await callSend("30", pdfFile());
    expect(status).toBe(201);
    expect(data.contract_id).toBe(6);
    expect(uploadFileMock.mock.calls[0][0]).toMatch(/^contracts\/q30\/shop-\d+\.pdf$/);
    expect(createContract).toHaveBeenCalledWith({ data: { quotation_id: 30, file_url: UPLOADED_URL } });
  });

  testCase(CT, {
    no: "02",
    category: "Validation",
    scenario: "ไม่ได้แนบไฟล์ → 400",
    prerequisites: "login อยู่",
    data: "quotation_id = 30 · ไม่มีไฟล์",
    steps: ["POST /api/admin/contracts"],
    expected: "400 กรุณาเลือกไฟล์ · ไม่อัปโหลด ไม่บันทึก",
  }, async () => {
    const { status, data } = await callSend("30", null);
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณาเลือกไฟล์");
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "03",
    category: "Validation",
    scenario: "ไฟล์ไม่ใช่ PDF → 400",
    prerequisites: "login อยู่",
    data: "file = สัญญา.jpg",
    steps: ["POST /api/admin/contracts"],
    expected: "400 รับเฉพาะไฟล์ PDF",
  }, async () => {
    const { status, data } = await callSend("30", imageFile());
    expect(status).toBe(400);
    expect(data.error).toBe("รับเฉพาะไฟล์ PDF");
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "04",
    category: "Validation",
    scenario: "ไฟล์เกิน 4 MB → 400",
    prerequisites: "login อยู่",
    data: "file = PDF ขนาด 4 MB + 1 byte",
    steps: ["POST /api/admin/contracts"],
    expected: "400 ไฟล์ต้องไม่เกิน 4 MB",
  }, async () => {
    const { status, data } = await callSend("30", pdfFile(4 * 1024 * 1024 + 1));
    expect(status).toBe(400);
    expect(data.error).toBe("ไฟล์ต้องไม่เกิน 4 MB");
  });

  testCase(CT, {
    no: "05",
    category: "Validation",
    scenario: "ไม่พบใบเสนอราคา → 404",
    prerequisites: "login อยู่ · ไม่มีใบ 999",
    data: "quotation_id = 999",
    steps: ["POST /api/admin/contracts"],
    expected: "404 ไม่พบใบเสนอราคา",
  }, async () => {
    findQuotation.mockResolvedValue(null);
    const { status } = await callSend("999", pdfFile());
    expect(status).toBe(404);
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCaseEach(CT, ["pending", "changes_requested", "rejected"], {
    no: "06",
    category: "Business Logic",
    scenario: "ลูกค้ายังไม่อนุมัติ → ส่งไม่ได้ 409",
    prerequisites: "login อยู่ · ใบ 30 สถานะ pending / changes_requested / rejected",
    data: "quotation_id = 30 · file = สัญญา.pdf",
    steps: ["POST /api/admin/contracts"],
    expected: "409 ลูกค้ายังไม่อนุมัติใบเสนอราคา · ไม่อัปโหลด",
  }, async (currentStatus) => {
    findQuotation.mockResolvedValue({ ...QUOTATION, status: currentStatus });
    const { status, data } = await callSend("30", pdfFile());
    expect(status).toBe(409);
    expect(data.error).toBe("ลูกค้ายังไม่อนุมัติใบเสนอราคา");
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "07",
    category: "Business Logic",
    scenario: "มีใบสัญญาแล้ว → ส่งซ้ำไม่ได้ 409",
    prerequisites: "login อยู่ · ใบ 30 มีใบสัญญา 5 แล้ว",
    data: "quotation_id = 30 · file = สัญญา.pdf",
    steps: ["POST /api/admin/contracts"],
    expected: "409 ใบเสนอราคานี้มีใบสัญญาแล้ว · ไม่อัปโหลด",
  }, async () => {
    findQuotation.mockResolvedValue({ ...QUOTATION, contract: { contract_id: 5 } });
    const { status, data } = await callSend("30", pdfFile());
    expect(status).toBe(409);
    expect(data.error).toBe("ใบเสนอราคานี้มีใบสัญญาแล้ว");
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "08",
    category: "Authentication",
    scenario: "ไม่ได้ login → 401",
    prerequisites: "ไม่มี cookie แอดมิน",
    data: "quotation_id = 30 · file = สัญญา.pdf",
    steps: ["POST /api/admin/contracts"],
    expected: "401 · ไม่อัปโหลด ไม่บันทึก",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callSend("30", pdfFile());
    expect(status).toBe(401);
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(createContract).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 3: ให้ลูกค้าเซ็นใหม่ (reject)
// ============================================================
describe("ให้ลูกค้าเซ็นใหม่", () => {
  testCase(CT, {
    no: "09",
    category: "Contract",
    scenario: "ส่งกลับสำเร็จ → กลับเป็น pending + เก็บข้อความ · ไฟล์เดิมไม่ถูกล้าง",
    prerequisites: "login อยู่ · ใบสัญญา 5 สถานะ signed",
    data: '{ note: "ยังไม่ได้เซ็นหน้า 2" }',
    steps: ["POST /api/admin/contracts/5/reject", "ตรวจข้อมูลที่บันทึก"],
    expected: "200 · บันทึกแค่ status: pending และ review_note (ไม่แตะ signed_file_url / signed_at)",
  }, async () => {
    const { status, data } = await callReject("5", { note: "  ยังไม่ได้เซ็นหน้า 2  " });
    expect(status).toBe(200);
    expect(data.review_note).toBe("ยังไม่ได้เซ็นหน้า 2");
    expect(updateContract).toHaveBeenCalledWith({
      where: { contract_id: 5 },
      data: { status: "pending", review_note: "ยังไม่ได้เซ็นหน้า 2" },
    });
  });

  testCase(CT, {
    no: "10",
    category: "Validation",
    scenario: "ไม่พิมพ์ข้อความ (หรือมีแต่ช่องว่าง) → 400",
    prerequisites: "login อยู่ · ใบสัญญา 5 สถานะ signed",
    data: '{ note: "   " }',
    steps: ["POST /api/admin/contracts/5/reject"],
    expected: "400 กรุณาบอกลูกค้าว่าต้องแก้อะไร · ไม่บันทึก",
  }, async () => {
    const { status, data } = await callReject("5", { note: "   " });
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณาบอกลูกค้าว่าต้องแก้อะไร");
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCaseEach(CT, ["pending", "accepted"], {
    no: "11",
    category: "Business Logic",
    scenario: "ใบที่ไม่ได้รอตรวจ → ส่งกลับไม่ได้ 409",
    prerequisites: "login อยู่ · ใบสัญญา 5 สถานะ pending / accepted",
    data: '{ note: "เซ็นใหม่" }',
    steps: ["POST /api/admin/contracts/5/reject"],
    expected: "409 ใบสัญญานี้ไม่ได้รอตรวจ · ไม่บันทึก",
  }, async (currentStatus) => {
    findContract.mockResolvedValue({ ...CONTRACT, status: currentStatus });
    const { status, data } = await callReject("5", { note: "เซ็นใหม่" });
    expect(status).toBe(409);
    expect(data.error).toBe("ใบสัญญานี้ไม่ได้รอตรวจ");
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "12",
    category: "Validation",
    scenario: "ไม่พบใบสัญญา → 404",
    prerequisites: "login อยู่ · ไม่มีใบสัญญา 999",
    data: '{ note: "เซ็นใหม่" }',
    steps: ["POST /api/admin/contracts/999/reject"],
    expected: "404 ไม่พบใบสัญญา",
  }, async () => {
    findContract.mockResolvedValue(null);
    const { status } = await callReject("999", { note: "เซ็นใหม่" });
    expect(status).toBe(404);
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "13",
    category: "Authentication",
    scenario: "ไม่ได้ login → 401",
    prerequisites: "ไม่มี cookie แอดมิน",
    data: '{ note: "เซ็นใหม่" }',
    steps: ["POST /api/admin/contracts/5/reject"],
    expected: "401 · ไม่บันทึก",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callReject("5", { note: "เซ็นใหม่" });
    expect(status).toBe(401);
    expect(updateContract).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: ตรวจผ่าน ยืนยันใบสัญญา (confirm)
// ============================================================
describe("ยืนยันใบสัญญา", () => {
  testCase(CT, {
    no: "14",
    category: "Contract",
    scenario: "ยืนยันสำเร็จ → accepted + ล้างข้อความให้แก้ + แจ้งลูกค้าทาง LINE",
    prerequisites: "login อยู่ · ใบสัญญา 5 สถานะ signed",
    data: "ไม่มี body",
    steps: ["POST /api/admin/contracts/5/confirm", "ตรวจข้อมูลที่บันทึก + การแจ้งเตือน"],
    expected: '200 { status: "accepted" } · บันทึก status: accepted, review_note: null · เรียก notifyContractConfirmed(5)',
  }, async () => {
    const { status, data } = await callConfirm("5");
    expect(status).toBe(200);
    expect(data.status).toBe("accepted");
    expect(updateContract).toHaveBeenCalledWith({
      where: { contract_id: 5 },
      data: { status: "accepted", review_note: null },
    });
    expect(notifyConfirmedMock).toHaveBeenCalledWith(5);
  });

  testCaseEach(CT, ["pending", "accepted"], {
    no: "15",
    category: "Business Logic",
    scenario: "ใบที่ไม่ได้รอตรวจ (ลูกค้ายังไม่ส่ง / ยืนยันไปแล้ว) → 409",
    prerequisites: "login อยู่ · ใบสัญญา 5 สถานะ pending / accepted",
    data: "ไม่มี body",
    steps: ["POST /api/admin/contracts/5/confirm"],
    expected: "409 ใบสัญญานี้ไม่ได้รอตรวจ · ไม่บันทึก · ไม่ส่ง LINE",
  }, async (currentStatus) => {
    findContract.mockResolvedValue({ ...CONTRACT, status: currentStatus });
    const { status, data } = await callConfirm("5");
    expect(status).toBe(409);
    expect(data.error).toBe("ใบสัญญานี้ไม่ได้รอตรวจ");
    expect(updateContract).not.toHaveBeenCalled();
    expect(notifyConfirmedMock).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "16",
    category: "Validation",
    scenario: "ไม่พบใบสัญญา → 404",
    prerequisites: "login อยู่ · ไม่มีใบสัญญา 999",
    data: "ไม่มี body",
    steps: ["POST /api/admin/contracts/999/confirm"],
    expected: "404 ไม่พบใบสัญญา",
  }, async () => {
    findContract.mockResolvedValue(null);
    const { status, data } = await callConfirm("999");
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบสัญญา");
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCaseEach(CT, ["abc", "-1"], {
    no: "17",
    category: "Validation",
    scenario: "รหัสใบสัญญาไม่ใช่ตัวเลข → 404",
    prerequisites: "login อยู่",
    data: "id = abc / -1",
    steps: ["POST /api/admin/contracts/{id}/confirm"],
    expected: "404 ไม่พบใบสัญญา · ไม่ค้น DB",
  }, async (id) => {
    const { status } = await callConfirm(id);
    expect(status).toBe(404);
    expect(findContract).not.toHaveBeenCalled();
  });

  testCase(CT, {
    no: "18",
    category: "Authentication",
    scenario: "ไม่ได้ login → 401",
    prerequisites: "ไม่มี cookie แอดมิน",
    data: "ไม่มี body",
    steps: ["POST /api/admin/contracts/5/confirm"],
    expected: "401 · ไม่บันทึก · ไม่ส่ง LINE",
  }, async () => {
    getSessionMock.mockResolvedValue(null);
    const { status } = await callConfirm("5");
    expect(status).toBe(401);
    expect(updateContract).not.toHaveBeenCalled();
    expect(notifyConfirmedMock).not.toHaveBeenCalled();
  });
});
