// ทดสอบ API ใบสัญญาฝั่งลูกค้า (LIFF)
//   POST /api/liff/contracts/{id}/signed   ลูกค้าส่งใบสัญญาที่เซ็นแล้ว   app/api/liff/contracts/[id]/signed/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่อัปโหลด R2 จริง ไม่ถาม LINE จริง: จำลอง currentCustomer, prisma, uploadFile
import { POST as sendSigned } from "@/app/api/liff/contracts/[id]/signed/route";
import { currentCustomer } from "@/lib/liff-auth";
import { prisma } from "@/lib/prisma";
import { uploadFile } from "@/lib/r2";
import { MAX_UPLOAD_MB } from "@/lib/upload-rules";
import { testCase, testCaseEach } from "./test-case";

// unauthorized เป็นฟังก์ชันธรรมดา (ตอบ 401) → ใช้ตัวจริง / currentCustomer ต้องถาม LINE → จำลอง
jest.mock("@/lib/liff-auth", () => ({
  ...jest.requireActual("@/lib/liff-auth"),
  currentCustomer: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    contract: { findFirst: jest.fn(), update: jest.fn() },
  },
}));
jest.mock("@/lib/r2", () => ({ uploadFile: jest.fn() }));

const currentCustomerMock = currentCustomer as jest.Mock;
const findContract = prisma.contract.findFirst as jest.Mock;
const updateContract = prisma.contract.update as jest.Mock;
const uploadFileMock = uploadFile as jest.Mock;

// ============================================================
// บล็อก 1: ข้อมูลตัวอย่าง + ตัวช่วย
// ============================================================
// ลูกค้า customer_id 1 (login LINE อยู่)
const CUSTOMER = { customer_id: 1 };

// ใบสัญญา 5 ของใบเสนอราคา 30 · ร้านส่งมาแล้ว รอลูกค้าเซ็น · เคยโดนตีกลับ (มี review_note)
const CONTRACT = {
  contract_id: 5,
  quotation_id: 30,
  status: "pending",
  file_url: "https://files.example.com/contracts/q30/shop-1.pdf",
  signed_file_url: null,
  signed_at: null,
  review_note: "ยังไม่ได้เซ็นหน้า 2",
};

const UPLOADED_URL = "https://files.example.com/contracts/q30/signed-2.pdf";

// ไฟล์ทดสอบ: PDF เล็กๆ / รูป
function pdfFile(sizeBytes = 100) {
  return new File([new Uint8Array(sizeBytes)], "เซ็นแล้ว.pdf", { type: "application/pdf" });
}
function imageFile() {
  return new File([new Uint8Array(100)], "เซ็นแล้ว.jpg", { type: "image/jpeg" });
}

// ยิง POST /api/liff/contracts/{id}/signed แบบฟอร์มแนบไฟล์ แล้วได้ { status, data }
//   file = null → ไม่แนบไฟล์
async function callSigned(id: string, file: File | null) {
  const form = new FormData();
  if (file) form.set("file", file);
  const request = new Request(`http://localhost/api/liff/contracts/${id}/signed`, { method: "POST", body: form });
  const response = await sendSigned(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.clearAllMocks();
  currentCustomerMock.mockResolvedValue(CUSTOMER);   // login LINE อยู่
  findContract.mockResolvedValue(CONTRACT);
  updateContract.mockResolvedValue({});
  uploadFileMock.mockResolvedValue(UPLOADED_URL);
});

// TODO: เทียบเลข UC กับเล่ม (ลูกค้าส่งใบสัญญาที่เซ็นแล้ว · Use Case 15 ข้อ 3)
const LCT = { code: "LCT", ref: "UC 15", verified: false };

// ============================================================
// บล็อก 2: ส่งสำเร็จ
// ============================================================
describe("ลูกค้าส่งใบสัญญาที่เซ็นแล้ว: สำเร็จ", () => {
  testCase(LCT, {
    no: "01",
    category: "Contract",
    scenario: "ส่ง PDF สำเร็จ → อัปโหลด R2 + เปลี่ยนเป็นรอร้านตรวจ + ล้างข้อความที่ร้านให้แก้",
    prerequisites: "login LINE (customer 1) · ใบสัญญา 5 ของลูกค้าคนนี้ สถานะ pending มี review_note",
    data: "id = 5 · file = เซ็นแล้ว.pdf (100 bytes)",
    steps: ["POST /api/liff/contracts/5/signed", "ตรวจการอัปโหลดและการบันทึก"],
    expected: "200 { signed_file_url } · อัปโหลดชื่อ contracts/q30/signed-<เวลา>.pdf · status = signed · มี signed_at · review_note = null",
  }, async () => {
    const { status, data } = await callSigned("5", pdfFile());
    expect(status).toBe(200);
    expect(data.signed_file_url).toBe(UPLOADED_URL);
    expect(uploadFileMock.mock.calls[0][0]).toMatch(/^contracts\/q30\/signed-\d+\.pdf$/);
    expect(uploadFileMock.mock.calls[0][2]).toBe("application/pdf");

    const saved = updateContract.mock.calls[0][0];
    expect(saved.where).toEqual({ contract_id: 5 });
    expect(saved.data.signed_file_url).toBe(UPLOADED_URL);
    expect(saved.data.status).toBe("signed");
    expect(saved.data.signed_at).toBeInstanceOf(Date);
    expect(saved.data.review_note).toBeNull();
  });

  testCase(LCT, {
    no: "02",
    category: "Security",
    scenario: "หาใบสัญญาโดยกรองด้วยลูกค้าที่ login อยู่",
    prerequisites: "login LINE (customer 1)",
    data: "id = 5",
    steps: ["POST /api/liff/contracts/5/signed", "ตรวจเงื่อนไขที่ใช้ค้นใบสัญญา"],
    expected: "ค้นด้วย contract_id 5 และ customer_id 1 (ผ่านใบเสนอราคา → ใบประเมิน)",
  }, async () => {
    await callSigned("5", pdfFile());
    expect(findContract).toHaveBeenCalledWith({
      where: {
        contract_id: 5,
        quotation: { price_estimate: { customer_id: 1 } },
      },
    });
  });
});

// ============================================================
// บล็อก 3: ไม่สำเร็จ
// ============================================================
describe("ลูกค้าส่งใบสัญญาที่เซ็นแล้ว: ไม่สำเร็จ", () => {
  testCase(LCT, {
    no: "03",
    category: "Authentication",
    scenario: "ยังไม่ login LINE → 401",
    prerequisites: "ไม่ได้ login LINE",
    data: "id = 5 · file = เซ็นแล้ว.pdf",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "401 · ไม่อัปโหลด ไม่บันทึก",
  }, async () => {
    currentCustomerMock.mockResolvedValue(null);
    const { status } = await callSigned("5", pdfFile());
    expect(status).toBe(401);
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCaseEach(LCT, ["abc", "0x5", "-1"], {
    no: "04",
    category: "Validation",
    scenario: "รหัสใบสัญญาไม่ใช่ตัวเลข → 404",
    prerequisites: "login LINE",
    data: "id = abc / 0x5 / -1",
    steps: ["POST /api/liff/contracts/{id}/signed"],
    expected: "404 ไม่พบใบสัญญา · ไม่ค้น DB",
  }, async (id) => {
    const { status, data } = await callSigned(id, pdfFile());
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบสัญญา");
    expect(findContract).not.toHaveBeenCalled();
  });

  testCase(LCT, {
    no: "05",
    category: "Validation",
    scenario: "ไม่แนบไฟล์ → 400",
    prerequisites: "login LINE",
    data: "id = 5 · ไม่มี file",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "400 กรุณาเลือกไฟล์",
  }, async () => {
    const { status, data } = await callSigned("5", null);
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณาเลือกไฟล์");
  });

  testCase(LCT, {
    no: "06",
    category: "Validation",
    scenario: "ไฟล์ว่าง (0 bytes) → 400",
    prerequisites: "login LINE",
    data: "id = 5 · file = PDF 0 bytes",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "400 กรุณาเลือกไฟล์",
  }, async () => {
    const { status, data } = await callSigned("5", pdfFile(0));
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณาเลือกไฟล์");
  });

  testCase(LCT, {
    no: "07",
    category: "Validation",
    scenario: "ไม่ใช่ PDF (รูป jpg) → 400",
    prerequisites: "login LINE",
    data: "id = 5 · file = เซ็นแล้ว.jpg",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "400 รับเฉพาะไฟล์ PDF · ไม่อัปโหลด",
  }, async () => {
    const { status, data } = await callSigned("5", imageFile());
    expect(status).toBe(400);
    expect(data.error).toBe("รับเฉพาะไฟล์ PDF");
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(LCT, {
    no: "08",
    category: "Validation",
    scenario: `ไฟล์เกิน ${MAX_UPLOAD_MB} MB → 400`,
    prerequisites: "login LINE",
    data: `id = 5 · file = PDF ${MAX_UPLOAD_MB} MB + 1 byte`,
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: `400 ไฟล์ต้องไม่เกิน ${MAX_UPLOAD_MB} MB · ไม่อัปโหลด`,
  }, async () => {
    const { status, data } = await callSigned("5", pdfFile(MAX_UPLOAD_MB * 1024 * 1024 + 1));
    expect(status).toBe(400);
    expect(data.error).toBe(`ไฟล์ต้องไม่เกิน ${MAX_UPLOAD_MB} MB`);
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  testCase(LCT, {
    no: "09",
    category: "Security",
    scenario: "ใบสัญญาของลูกค้าคนอื่น (หรือไม่มีใบนี้) → 404",
    prerequisites: "login LINE (customer 1) · ใบสัญญา 7 เป็นของลูกค้าคนอื่น",
    data: "id = 7 · file = เซ็นแล้ว.pdf",
    steps: ["POST /api/liff/contracts/7/signed"],
    expected: "404 ไม่พบใบสัญญา · ไม่อัปโหลด ไม่บันทึก",
  }, async () => {
    findContract.mockResolvedValue(null); // กรองด้วย customer_id แล้วไม่เจอ
    const { status, data } = await callSigned("7", pdfFile());
    expect(status).toBe(404);
    expect(data.error).toBe("ไม่พบใบสัญญา");
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCaseEach(LCT, ["signed", "accepted"], {
    no: "10",
    category: "Business Logic",
    scenario: "ส่งไปแล้ว / ร้านยืนยันแล้ว → 409 ส่งซ้ำไม่ได้",
    prerequisites: "login LINE · ใบสัญญา 5 สถานะ signed หรือ accepted",
    data: "id = 5 · file = เซ็นแล้ว.pdf",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "409 · ไม่อัปโหลด ไม่บันทึก",
  }, async (contractStatus) => {
    findContract.mockResolvedValue({ ...CONTRACT, status: contractStatus });
    const { status } = await callSigned("5", pdfFile());
    expect(status).toBe(409);
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(updateContract).not.toHaveBeenCalled();
  });

  testCase(LCT, {
    no: "11",
    category: "Error Handling",
    scenario: "อัปโหลด R2 ไม่สำเร็จ → 500 และไม่บันทึกอะไร",
    prerequisites: "login LINE · R2 ล่ม",
    data: "id = 5 · file = เซ็นแล้ว.pdf",
    steps: ["POST /api/liff/contracts/5/signed"],
    expected: "500 · ไม่ update ใบสัญญา (สถานะยังเป็น pending)",
  }, async () => {
    uploadFileMock.mockRejectedValue(new Error("R2 down"));
    const { status } = await callSigned("5", pdfFile());
    expect(status).toBe(500);
    expect(updateContract).not.toHaveBeenCalled();
  });
});
