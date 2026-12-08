// ทดสอบ API login แอดมิน (app/api/admin/login/route.ts)  รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง prisma.admin.findUnique ให้คืนแอดมินที่เราเตรียมไว้
//   ไม่ตั้ง cookie จริง: จำลอง createSession แล้วเช็กว่าถูกเรียกด้วย admin_id ที่ถูกต้อง
//   รหัสผ่านใช้ bcrypt จริง จะได้รู้ว่าเทียบ hash ถูกวิธี
import bcrypt from "bcryptjs";
import { POST } from "@/app/api/admin/login/route";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";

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

// ============================================================
// บล็อก 2: login สำเร็จ
// ============================================================
describe("login สำเร็จ", () => {
  test("TC-L01 username + รหัสถูก → 200 และสร้าง session ด้วย admin_id 2", async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin", password: PASSWORD }));
    expect(status).toBe(200);
    expect(data).toEqual({ ok: true });
    expect(createSessionMock).toHaveBeenCalledTimes(1);
    expect(createSessionMock).toHaveBeenCalledWith(2);
  });

  test("TC-L02 username มีช่องว่างหัวท้าย \" admin \" → ตัดช่องว่างแล้ว login ได้", async () => {
    const { status } = await callLogin(JSON.stringify({ username: " admin ", password: PASSWORD }));
    expect(status).toBe(200);
    expect(findAdmin).toHaveBeenCalledWith({ where: { username: "admin" } });
  });
});

// ============================================================
// บล็อก 3: ข้อมูลไม่ครบ / ผิดรูปแบบ → 400 และไม่ค้นฐานข้อมูล
// ============================================================
describe("ข้อมูลไม่ครบ → 400", () => {
  test("TC-L03 ไม่กรอกรหัสผ่าน → 400", async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin" }));
    expect(status).toBe(400);
    expect(data.error).toBe("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
  });

  test("TC-L04 ไม่กรอก username → 400", async () => {
    const { status } = await callLogin(JSON.stringify({ password: PASSWORD }));
    expect(status).toBe(400);
  });

  test("TC-L05 username เป็นช่องว่างล้วน \"   \" → ถือว่าไม่กรอก → 400", async () => {
    const { status } = await callLogin(JSON.stringify({ username: "   ", password: PASSWORD }));
    expect(status).toBe(400);
  });

  test("TC-L06 body ไม่ใช่ JSON (คนยิงมั่วด้วย Postman) → 400 ไม่ใช่ 500", async () => {
    const { status } = await callLogin("abc");
    expect(status).toBe(400);
  });

  test("TC-L07 ข้อมูลไม่ครบ → ไม่ค้นฐานข้อมูล และไม่สร้าง session", async () => {
    await callLogin(JSON.stringify({ username: "admin" }));
    expect(findAdmin).not.toHaveBeenCalled();
    expect(createSessionMock).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 4: username / รหัสผิด → 401 ข้อความเดียวกัน และไม่สร้าง session
// ============================================================
describe("username หรือรหัสผิด → 401", () => {
  test("TC-L08 รหัสผิด → 401 \"ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง\"", async () => {
    const { status, data } = await callLogin(JSON.stringify({ username: "admin", password: "wrong-pass" }));
    expect(status).toBe(401);
    expect(data.error).toBe(WRONG_LOGIN);
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  test("TC-L09 ไม่มี username นี้ในระบบ → 401", async () => {
    const { status } = await callLogin(JSON.stringify({ username: "nobody", password: PASSWORD }));
    expect(status).toBe(401);
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  test("TC-L10 username ผิด กับ รหัสผิด ได้ข้อความเหมือนกันทุกตัว (กันคนเดาว่า username ไหนมีจริง)", async () => {
    const wrongUser = await callLogin(JSON.stringify({ username: "nobody", password: PASSWORD }));
    const wrongPass = await callLogin(JSON.stringify({ username: "admin", password: "wrong-pass" }));
    expect(wrongUser.data).toEqual(wrongPass.data);
  });

  test("TC-L11 รหัสถูกแต่ตัวพิมพ์ต่าง \"CORRECT-PASS-123\" → 401 (รหัสแยกตัวพิมพ์เล็ก-ใหญ่)", async () => {
    const { status } = await callLogin(JSON.stringify({ username: "admin", password: PASSWORD.toUpperCase() }));
    expect(status).toBe(401);
  });

  test("TC-L12 รหัสมีช่องว่างเกินมา \" correct-pass-123\" → 401 (รหัสไม่ตัดช่องว่าง)", async () => {
    const { status } = await callLogin(JSON.stringify({ username: "admin", password: " " + PASSWORD }));
    expect(status).toBe(401);
  });
});
