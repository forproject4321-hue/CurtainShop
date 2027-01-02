// ทดสอบ API เปลี่ยนสถานะงาน
//   POST /api/admin/jobs/{id}/status   app/api/admin/jobs/[id]/status/route.ts
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง ไม่ส่ง LINE จริง: จำลอง getSession, prisma, notifyJobStatus
import { POST } from "@/app/api/admin/jobs/[id]/status/route";
import { getSession } from "@/lib/admin-auth";
import { notifyJobStatus } from "@/lib/line";
import { prisma } from "@/lib/prisma";
import { testCase } from "./test-case";

jest.mock("@/lib/admin-auth", () => ({ getSession: jest.fn() }));
jest.mock("@/lib/prisma", () => ({ prisma: { job: { findUnique: jest.fn(), update: jest.fn() } } }));
jest.mock("@/lib/line", () => ({ notifyJobStatus: jest.fn() }));

const getSessionMock = getSession as jest.Mock;
const findJob = prisma.job.findUnique as jest.Mock;
const updateJob = prisma.job.update as jest.Mock;
const notifyMock = notifyJobStatus as jest.Mock;

const JOBS = { code: "JOB", ref: "UC ?", verified: false }; // TODO: ใส่เลข UC ของสถานะงานตามเล่ม
const LOGIN = "login อยู่ (admin_id 2)";

// ส่งคำขอเปลี่ยนสถานะ · body เป็นข้อความ เพื่อเทสตอนส่งมาไม่ใช่ JSON ได้ด้วย
function send(id: string, body: string) {
  const request = new Request(`http://localhost/api/admin/jobs/${id}/status`, { method: "POST", body });
  return POST(request, { params: Promise.resolve({ id }) });
}

function sendStatus(nextStatus: string) {
  return send("21", JSON.stringify({ nextStatus }));
}

function expectNothingSaved() {
  expect(updateJob).not.toHaveBeenCalled();
  expect(notifyMock).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.resetAllMocks();
  getSessionMock.mockResolvedValue({ admin_id: 2 });
  jest.spyOn(console, "error").mockImplementation(() => {});
});

testCase(JOBS, {
  no: "01", category: "Authentication", scenario: "ยังไม่ login เปลี่ยนสถานะงานไม่ได้",
  prerequisites: "ไม่ได้ login", data: "งาน 21 → in_progress", steps: ["เรียก POST status"], expected: "401 ไม่บันทึก ไม่ส่ง LINE",
}, async () => {
  getSessionMock.mockResolvedValue(null);
  expect((await sendStatus("in_progress")).status).toBe(401);
  expectNothingSaved();
});

testCase(JOBS, {
  no: "02", category: "Validation", scenario: "เลขงานผิดรูปแบบ หรือไม่มีงานนี้",
  prerequisites: LOGIN, data: "id = abc / 999", steps: ["เรียก POST status"], expected: "404 ไม่บันทึก",
}, async () => {
  const body = JSON.stringify({ nextStatus: "in_progress" });
  expect((await send("abc", body)).status).toBe(404);
  findJob.mockResolvedValue(null);
  expect((await send("999", body)).status).toBe(404);
  expectNothingSaved();
});

testCase(JOBS, {
  no: "03", category: "Validation", scenario: "สถานะที่ไม่รับ รวมถึงปิดงานเอง",
  prerequisites: `${LOGIN}, งานเสร็จแล้ว`, data: "closed / pending / ค่าว่าง / ไม่มี body", steps: ["เรียก POST status"], expected: "400 ไม่บันทึก",
}, async () => {
  findJob.mockResolvedValue({ job_id: 21, status: "completed" });
  for (const nextStatus of ["closed", "pending", ""]) {
    expect((await sendStatus(nextStatus)).status).toBe(400);
  }
  expect((await send("21", "")).status).toBe(400);
  expectNothingSaved();
});

testCase(JOBS, {
  no: "04", category: "Business Logic", scenario: "ข้ามขั้น ย้อนกลับ หรือกดซ้ำไม่ได้",
  prerequisites: LOGIN, data: "pending → completed, completed → in_progress, in_progress → in_progress", steps: ["เรียก POST status"], expected: "409 ไม่บันทึก",
}, async () => {
  const wrongSteps = [["pending", "completed"], ["completed", "in_progress"], ["in_progress", "in_progress"], ["closed", "completed"]];
  for (const [status, nextStatus] of wrongSteps) {
    findJob.mockResolvedValue({ job_id: 21, status });
    expect((await sendStatus(nextStatus)).status).toBe(409);
  }
  expectNothingSaved();
});

testCase(JOBS, {
  no: "05", category: "Business Logic", scenario: "เริ่มงาน เก็บเวลาเริ่ม",
  prerequisites: `${LOGIN}, งานรอดำเนินการ`, data: "pending → in_progress", steps: ["เรียก POST status"], expected: "200 บันทึก started_at แล้วส่ง LINE",
}, async () => {
  findJob.mockResolvedValue({ job_id: 21, status: "pending" });
  const response = await sendStatus("in_progress");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "in_progress" });
  expect(updateJob.mock.calls).toEqual([[{ where: { job_id: 21 }, data: { status: "in_progress", started_at: expect.any(Date) } }]]);
  expect(notifyMock.mock.calls).toEqual([[21]]);
});

testCase(JOBS, {
  no: "06", category: "Business Logic", scenario: "งานเสร็จ เก็บเวลาเสร็จ โดยไม่ทับเวลาเริ่ม",
  prerequisites: `${LOGIN}, งานกำลังดำเนินการ`, data: "in_progress → completed", steps: ["เรียก POST status"], expected: "200 บันทึก completed_at ก่อนส่ง LINE",
}, async () => {
  findJob.mockResolvedValue({ job_id: 21, status: "in_progress" });
  expect((await sendStatus("completed")).status).toBe(200);
  expect(updateJob.mock.calls).toEqual([[{ where: { job_id: 21 }, data: { status: "completed", completed_at: expect.any(Date) } }]]);
  expect(updateJob.mock.invocationCallOrder[0]).toBeLessThan(notifyMock.mock.invocationCallOrder[0]);
});

testCase(JOBS, {
  no: "07", category: "Error Handling", scenario: "บันทึกไม่สำเร็จ",
  prerequisites: `${LOGIN}, ฐานข้อมูลมีปัญหา`, data: "pending → in_progress", steps: ["เรียก POST status"], expected: "500 ไม่ส่ง LINE",
}, async () => {
  findJob.mockResolvedValue({ job_id: 21, status: "pending" });
  updateJob.mockRejectedValue(new Error("DB ล่ม"));
  expect((await sendStatus("in_progress")).status).toBe(500);
  expect(notifyMock).not.toHaveBeenCalled();
});
