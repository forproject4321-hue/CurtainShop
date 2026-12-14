// ทดสอบ API login แอดมิน (app/api/admin/login/route.ts)  รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง prisma.admin.findUnique ให้คืนแอดมินที่เราเตรียมไว้
//   ไม่ตั้ง cookie จริง: จำลอง createSession แล้วเช็กว่าถูกเรียกด้วย admin_id ที่ถูกต้อง
//   รหัสผ่านใช้ bcrypt จริง จะได้รู้ว่าเทียบ hash ถูกวิธี
import bcrypt from "bcryptjs";
import { POST } from "@/app/api/admin/login/route";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";
import { testCase } from "./test-case";

jest.mock("@/lib/prisma", () => ({
  prisma: { admin: { findUnique: jest.fn() } },
}));
jest.mock("@/lib/session", () => ({
  createSession: jest.fn(),
}));

// ============================================================
// บล็อก 1: ข้อมูลทดสอบ
// ============================================================
const PASSWORD = "correct-pass-123";
// cost 4 = hash เร็ว (ของจริงใช้ 10) เทสจะได้ไม่ช้า ผลการเทียบเหมือนกัน
const ADMIN = {
  admin_id: 2,
  username: "admin",
  full_name: "แอดมินทดสอบ",
  password_hash: bcrypt.hashSync(PASSWORD, 4),
};
const WRONG_LOGIN = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";

const findAdmin = prisma.admin.findUnique as jest.Mock;
const createSessionMock = createSession as jest.Mock;

// สร้าง request แบบที่หน้าฟอร์มส่งมา: body = ข้อความ JSON
function loginRequest(body: string) {
  return new Request("http://localhost/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

// ส่ง request แล้วได้ { status, data } เช่น { status: 401, data: { error: "..." } }
async function callLogin(body: string) {
  const response = await POST(loginRequest(body));
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.clearAllMocks();
  // ค่าเริ่มต้น: ตาราง admin มีแค่ username "admin"
  findAdmin.mockImplementation(async ({ where }: { where: { username: string } }) => {
    if (where.username === ADMIN.username) return ADMIN;
    return null;
  });
});


// เทสในไฟล์นี้ = UC 11 เข้าสู่ระบบ (แอดมิน) ตาราง 3-11
const UC11 = { code: "UC11", ref: "UC 11", verified: true };

// ============================================================
// บล็อก 2: login สำเร็จ
// ============================================================
describe("login สำเร็จ", () => {
  testCase(UC11, {
    no: "01",
    category: "Authentication",
    scenario: "username + รหัสถูก → login สำเร็จ",
    prerequisites: "ตาราง admin มี username \"admin\" (admin_id 2)",
    data: "username=admin, password=correct-pass-123",
    steps: ["POST /api/admin/login", "ตรวจ status และ body", "ตรวจว่าสร้าง session"],
    expected: "200 { ok: true } และสร้าง session ด้วย admin_id 2 หนึ่งครั้ง",
  }, async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin", password: PASSWORD }));
    expect(status).toBe(200);
    expect(data).toEqual({ ok: true });
    expect(createSessionMock).toHaveBeenCalledTimes(1);
    expect(createSessionMock).toHaveBeenCalledWith(2);
  });

  testCase(UC11, {
    no: "02",
    category: "Validation",
    scenario: "username มีช่องว่างหัวท้าย → ตัดช่องว่างแล้ว login ได้",
    prerequisites: "ตาราง admin มี username \"admin\"",
    data: "username=\" admin \", password=correct-pass-123",
    steps: ["POST /api/admin/login", "ตรวจ status", "ตรวจ username ที่ใช้ค้นฐานข้อมูล"],
    expected: "200 และค้นฐานข้อมูลด้วย username \"admin\"",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ username: " admin ", password: PASSWORD }));
    expect(status).toBe(200);
    expect(findAdmin).toHaveBeenCalledWith({ where: { username: "admin" } });
  });
});

// ============================================================
// บล็อก 3: ข้อมูลไม่ครบ / ผิดรูปแบบ → 400 และไม่ค้นฐานข้อมูล
// ============================================================
describe("ข้อมูลไม่ครบ → 400", () => {
  testCase(UC11, {
    no: "03",
    category: "Validation",
    scenario: "ไม่กรอกรหัสผ่าน → 400",
    prerequisites: "-",
    data: "username=admin (ไม่มี password)",
    steps: ["POST /api/admin/login", "ตรวจ status และข้อความ"],
    expected: "400 \"กรุณากรอกชื่อผู้ใช้และรหัสผ่าน\"",
  }, async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin" }));
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
  });

  testCase(UC11, {
    no: "04",
    category: "Validation",
    scenario: "ไม่กรอก username → 400",
    prerequisites: "-",
    data: "password=correct-pass-123 (ไม่มี username)",
    steps: ["POST /api/admin/login", "ตรวจ status"],
    expected: "400",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ password: PASSWORD }));
    expect(status).toBe(400);
  });

  testCase(UC11, {
    no: "05",
    category: "Validation",
    scenario: "username เป็นช่องว่างล้วน → ถือว่าไม่กรอก → 400",
    prerequisites: "-",
    data: "username=\"   \", password=correct-pass-123",
    steps: ["POST /api/admin/login", "ตรวจ status"],
    expected: "400",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ username: "   ", password: PASSWORD }));
    expect(status).toBe(400);
  });

  testCase(UC11, {
    no: "06",
    category: "Error Handling",
    scenario: "body ไม่ใช่ JSON (คนยิงมั่วด้วย Postman) → 400 ไม่ใช่ 500",
    prerequisites: "-",
    data: "body = \"abc\"",
    steps: ["POST /api/admin/login", "ตรวจ status"],
    expected: "400 (server ไม่พัง)",
  }, async () => {
    const { status } = await callLogin("abc");
    expect(status).toBe(400);
  });

  testCase(UC11, {
    no: "07",
    category: "Validation",
    scenario: "ข้อมูลไม่ครบ → ไม่ค้นฐานข้อมูล และไม่สร้าง session",
    prerequisites: "-",
    data: "username=admin (ไม่มี password)",
    steps: ["POST /api/admin/login", "ตรวจว่าไม่ค้นตาราง admin", "ตรวจว่าไม่สร้าง session"],
    expected: "ไม่ค้นฐานข้อมูล และไม่สร้าง session",
  }, async () => {
    await callLogin(JSON.stringify({ username: "admin" }));
    expect(findAdmin).not.toHaveBeenCalled();
    expect(createSessionMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: username / รหัสผิด → 401 ข้อความเดียวกัน และไม่สร้าง session
// ============================================================
describe("username หรือรหัสผิด → 401", () => {
  testCase(UC11, {
    no: "08",
    category: "Authentication",
    scenario: "รหัสผิด → 401",
    prerequisites: "ตาราง admin มี username \"admin\"",
    data: "username=admin, password=wrong-pass",
    steps: ["POST /api/admin/login", "ตรวจ status และข้อความ", "ตรวจว่าไม่สร้าง session"],
    expected: "401 \"ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง\" และไม่สร้าง session",
  }, async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin", password: "wrong-pass" }));
    expect(status).toBe(401);
    expect(data.error).toBe(WRONG_LOGIN);
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  testCase(UC11, {
    no: "09",
    category: "Authentication",
    scenario: "ไม่มี username นี้ในระบบ → 401",
    prerequisites: "ตาราง admin ไม่มี username \"nobody\"",
    data: "username=nobody, password=correct-pass-123",
    steps: ["POST /api/admin/login", "ตรวจ status", "ตรวจว่าไม่สร้าง session"],
    expected: "401 และไม่สร้าง session",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ username: "nobody", password: PASSWORD }));
    expect(status).toBe(401);
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  testCase(UC11, {
    no: "10",
    category: "Security",
    scenario: "username ผิด กับ รหัสผิด ได้ข้อความเหมือนกัน (กันคนเดาว่า username ไหนมีจริง)",
    prerequisites: "ตาราง admin มี username \"admin\"",
    data: "ครั้งที่ 1: username=nobody · ครั้งที่ 2: username=admin, password=wrong-pass",
    steps: ["POST login ด้วย username ผิด", "POST login ด้วยรหัสผิด", "เทียบ body ทั้งสองครั้ง"],
    expected: "body ของทั้งสองครั้งเหมือนกันทุกตัวอักษร",
  }, async () => {
    const wrongUser = await callLogin(JSON.stringify({ username: "nobody", password: PASSWORD }));
    const wrongPass = await callLogin(JSON.stringify({ username: "admin", password: "wrong-pass" }));
    expect(wrongUser.data).toEqual(wrongPass.data);
  });

  testCase(UC11, {
    no: "11",
    category: "Authentication",
    scenario: "รหัสถูกแต่ตัวพิมพ์ต่าง → 401 (รหัสแยกตัวพิมพ์เล็ก-ใหญ่)",
    prerequisites: "ตาราง admin มี username \"admin\"",
    data: "username=admin, password=CORRECT-PASS-123",
    steps: ["POST /api/admin/login", "ตรวจ status"],
    expected: "401",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ username: "admin", password: PASSWORD.toUpperCase() }));
    expect(status).toBe(401);
  });

  testCase(UC11, {
    no: "12",
    category: "Authentication",
    scenario: "รหัสมีช่องว่างเกินมา → 401 (รหัสไม่ตัดช่องว่าง)",
    prerequisites: "ตาราง admin มี username \"admin\"",
    data: "username=admin, password=\" correct-pass-123\"",
    steps: ["POST /api/admin/login", "ตรวจ status"],
    expected: "401",
  }, async () => {
    const { status } = await callLogin(JSON.stringify({ username: "admin", password: " " + PASSWORD }));
    expect(status).toBe(401);
  });
});
