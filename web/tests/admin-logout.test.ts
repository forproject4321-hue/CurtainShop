// ทดสอบ API logout แอดมิน (app/api/admin/logout/route.ts)  รันด้วย: npm test
//   ใช้ lib/session.ts ตัวจริง (createSession / deleteSession)
//   cookie จำลองด้วย jest.fn() แล้วเช็กว่าตั้ง / ลบ cookie ชื่ออะไร

import { testCase } from "./test-case";

const cookieSet = jest.fn();
const cookieDelete = jest.fn();
jest.mock("next/headers", () => ({
  cookies: async () => ({ set: cookieSet, delete: cookieDelete, get: jest.fn() }),
}));

// lib/session.ts อ่าน SESSION_SECRET ตอนโหลดไฟล์ → ต้องตั้งก่อน import (จึงใช้ import แบบ await ข้างล่าง)
process.env.SESSION_SECRET = "test-secret-for-jest-only-32-chars!!";

type LogoutRoute = typeof import("@/app/api/admin/logout/route");
type SessionModule = typeof import("@/lib/session");
let logoutRoute: LogoutRoute;
let session: SessionModule;

beforeAll(async () => {
  logoutRoute = await import("@/app/api/admin/logout/route");
  session = await import("@/lib/session");
});

beforeEach(() => {
  jest.clearAllMocks();
});

// เทสในไฟล์นี้ = ออกจากระบบ ยังไม่มี UC ในเล่ม (ดู docs/notes-admin-auth.md ข้อ 6) → Additional Test
//   ถ้าเพิ่ม UC "ออกจากระบบ" ในเล่มแล้ว → แก้ code + ref เป็นเลข UC นั้น
const LOGOUT = { code: "ADD-OUT", ref: "-", verified: true };

// ============================================================
// บล็อก 1: logout สำเร็จ
// ============================================================
describe("logout", () => {
  testCase(LOGOUT, {
    no: "01",
    category: "Authentication",
    scenario: "logout → 200",
    prerequisites: "-",
    data: "-",
    steps: ["POST /api/admin/logout", "ตรวจ status และ body"],
    expected: "200 { ok: true }",
  }, async () => {
    const response = await logoutRoute.POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  testCase(LOGOUT, {
    no: "02",
    category: "Authentication",
    scenario: "logout → ลบ cookie session",
    prerequisites: "-",
    data: "-",
    steps: ["POST /api/admin/logout", "ตรวจการลบ cookie"],
    expected: "ลบ cookie ชื่อ admin_session 1 ครั้ง",
  }, async () => {
    await logoutRoute.POST();
    expect(cookieDelete).toHaveBeenCalledTimes(1);
    expect(cookieDelete).toHaveBeenCalledWith("admin_session");
  });

  testCase(LOGOUT, {
    no: "03",
    category: "Authentication",
    scenario: "logout ไม่ตั้ง cookie ใหม่ (ไม่สร้าง session ทับ)",
    prerequisites: "-",
    data: "-",
    steps: ["POST /api/admin/logout", "ตรวจการตั้ง cookie"],
    expected: "ไม่มีการตั้ง cookie",
  }, async () => {
    await logoutRoute.POST();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 2: กรณีพิเศษ
// ============================================================
describe("กรณีพิเศษ", () => {
  testCase(LOGOUT, {
    no: "04",
    category: "Error Handling",
    scenario: "ยังไม่ได้ login แล้วกด logout → ยังได้ 200",
    prerequisites: "ไม่ได้ login (ไม่มี cookie)",
    data: "-",
    steps: ["POST /api/admin/logout", "ตรวจ status"],
    expected: "200 (ผลเหมือนกัน คือไม่มี session)",
  }, async () => {
    // ไม่มี cookie อยู่ก่อน: cookies().delete ก็แค่ไม่มีอะไรให้ลบ
    const response = await logoutRoute.POST();
    expect(response.status).toBe(200);
  });

  testCase(LOGOUT, {
    no: "05",
    category: "Error Handling",
    scenario: "กด logout 2 ครั้งติดกัน → ไม่ error",
    prerequisites: "-",
    data: "-",
    steps: ["POST /api/admin/logout ครั้งที่ 1", "POST ครั้งที่ 2", "ตรวจ status ทั้งสองครั้ง"],
    expected: "200 ทั้งสองครั้ง",
  }, async () => {
    const first = await logoutRoute.POST();
    const second = await logoutRoute.POST();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  testCase(LOGOUT, {
    no: "06",
    category: "Authentication",
    scenario: "login กับ logout ใช้ cookie ชื่อเดียวกัน",
    prerequisites: "login แล้ว (createSession(2))",
    data: "admin_id 2",
    steps: ["createSession(2)", "POST /api/admin/logout", "เทียบชื่อ cookie ที่ตั้งกับที่ลบ"],
    expected: "ชื่อ cookie ตรงกัน (ถ้าสะกดต่างกัน logout จะลบไม่โดน)",
  }, async () => {
    await session.createSession(2); // จำลอง login
    await logoutRoute.POST();
    const setName = cookieSet.mock.calls[0][0];
    const deleteName = cookieDelete.mock.calls[0][0];
    expect(deleteName).toBe(setName);
  });

  testCase(LOGOUT, {
    no: "07",
    category: "Security",
    scenario: "logout รับแค่ POST ไม่มี GET",
    prerequisites: "-",
    data: "-",
    steps: ["ตรวจ method ที่ route ส่งออก"],
    expected: "มี POST ไม่มี GET (กันเว็บอื่นฝังลิงก์ / รูป ให้แอดมินหลุดออกจากระบบ)",
  }, () => {
    expect("POST" in logoutRoute).toBe(true);
    expect("GET" in logoutRoute).toBe(false);
  });
});
