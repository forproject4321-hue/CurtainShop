// ทดสอบการเช็ก login แอดมิน (lib/admin-auth.ts)  รันด้วย: npm test
//   verifySession  ใช้ในหน้าเว็บ: ไม่ login → redirect ไป /admin/login
//   getSession     ใช้ใน API:   ไม่ login → null (ให้ API ตอบ 401 เอง)
//   currentAdmin   ใช้ในหน้าเว็บ: ได้ข้อมูลแอดมิน (ชื่อ) จากตาราง admin
//   token ใน cookie สร้างด้วย lib/session.ts ตัวจริง / ตาราง admin จำลองด้วย jest.fn()

import { testCase } from "./test-case";

// cookie ที่เบราว์เซอร์ส่งมา: เปลี่ยนค่าได้ในแต่ละเทส (undefined = ไม่มี cookie)
let cookieValue: string | undefined;
jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "admin_session" && cookieValue ? { value: cookieValue } : undefined),
    set: jest.fn(),
    delete: jest.fn(),
  }),
}));

// redirect ของ Next.js จริงจะ throw เพื่อหยุดการทำงาน → จำลองให้ throw ข้อความที่บอกปลายทาง
const redirectMock = jest.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
jest.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

const findAdmin = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: { admin: { findUnique: (args: unknown) => findAdmin(args) } },
}));

// lib/session.ts อ่าน SESSION_SECRET ตอนโหลดไฟล์ → ต้องตั้งก่อน import (จึงใช้ import แบบ await ข้างล่าง)
process.env.SESSION_SECRET = "test-secret-for-jest-only-32-chars!!";

type AuthModule = typeof import("@/lib/admin-auth");
type SessionModule = typeof import("@/lib/session");
let auth: AuthModule;
let session: SessionModule;

beforeAll(async () => {
  auth = await import("@/lib/admin-auth");
  session = await import("@/lib/session");
});

// token ที่ถูกต้องของแอดมิน id ที่ระบุ (แบบเดียวกับที่ login สร้าง)
async function validToken(adminId: number) {
  return session.encrypt({ admin_id: adminId, expiresAt: new Date().toISOString() });
}

const ADMIN_ROW = { admin_id: 2, username: "admin", full_name: "แอดมินทดสอบ" };

beforeEach(() => {
  jest.clearAllMocks();
  cookieValue = undefined;
  findAdmin.mockResolvedValue(ADMIN_ROW);
});


// เทสในไฟล์นี้ไม่มี UC ตรงๆ (การกันสิทธิ์หน้าแอดมิน) → Additional Test
const AUTH = { code: "ADD-AUTH", ref: "-", verified: true };

// ============================================================
// บล็อก 1: getSession (ใช้ใน API)
// ============================================================
describe("getSession (ใช้ใน API)", () => {
  testCase(AUTH, {
    no: "01",
    category: "Authorization",
    scenario: "API: มี cookie ถูกต้องของ admin 2 → ได้ session",
    prerequisites: "cookie admin_session ที่สร้างให้ admin_id 2",
    data: "token ถูกต้องของ admin_id 2",
    steps: ["เรียก getSession()", "ตรวจค่าที่ได้"],
    expected: "{ admin_id: 2 }",
  }, async () => {
    cookieValue = await validToken(2);
    expect(await auth.getSession()).toEqual({ admin_id: 2 });
  });

  testCase(AUTH, {
    no: "02",
    category: "Authorization",
    scenario: "API: ไม่มี cookie → null (ไม่ redirect)",
    prerequisites: "ไม่ได้ login",
    data: "ไม่มี cookie",
    steps: ["เรียก getSession()", "ตรวจค่าที่ได้", "ตรวจว่าไม่ redirect"],
    expected: "null และไม่ redirect (ให้ API ตอบ 401 เอง)",
  }, async () => {
    expect(await auth.getSession()).toBeNull();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  testCase(AUTH, {
    no: "03",
    category: "Security",
    scenario: "API: cookie ปลอม → null",
    prerequisites: "-",
    data: "cookie = \"not-a-real-token\"",
    steps: ["เรียก getSession()", "ตรวจค่าที่ได้"],
    expected: "null",
  }, async () => {
    cookieValue = "not-a-real-token";
    expect(await auth.getSession()).toBeNull();
  });
});

// ============================================================
// บล็อก 2: verifySession (ใช้ในหน้าเว็บ)
// ============================================================
describe("verifySession (ใช้ในหน้าเว็บ)", () => {
  testCase(AUTH, {
    no: "04",
    category: "Authorization",
    scenario: "หน้าเว็บ: มี cookie ถูกต้อง → ได้ admin_id และไม่ redirect",
    prerequisites: "cookie admin_session ของ admin_id 2",
    data: "token ถูกต้องของ admin_id 2",
    steps: ["เรียก verifySession()", "ตรวจ admin_id", "ตรวจว่าไม่ redirect"],
    expected: "admin_id = 2 และไม่ redirect",
  }, async () => {
    cookieValue = await validToken(2);
    const result = await auth.verifySession();
    expect(result.admin_id).toBe(2);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  testCase(AUTH, {
    no: "05",
    category: "Authorization",
    scenario: "หน้าเว็บ: ไม่มี cookie → redirect ไปหน้า login",
    prerequisites: "ไม่ได้ login",
    data: "ไม่มี cookie",
    steps: ["เรียก verifySession()", "ตรวจปลายทาง redirect"],
    expected: "redirect ไป /admin/login",
  }, async () => {
    await expect(auth.verifySession()).rejects.toThrow("REDIRECT:/admin/login");
  });

  testCase(AUTH, {
    no: "06",
    category: "Security",
    scenario: "หน้าเว็บ: cookie ปลอม → redirect ไปหน้า login",
    prerequisites: "-",
    data: "cookie = \"not-a-real-token\"",
    steps: ["เรียก verifySession()", "ตรวจปลายทาง redirect"],
    expected: "redirect ไป /admin/login",
  }, async () => {
    cookieValue = "not-a-real-token";
    await expect(auth.verifySession()).rejects.toThrow("REDIRECT:/admin/login");
  });
});

// ============================================================
// บล็อก 3: currentAdmin (ข้อมูลแอดมินที่ login อยู่ ใช้ใน AdminAvatar / หน้าแดชบอร์ด)
// ============================================================
describe("currentAdmin", () => {
  testCase(AUTH, {
    no: "07",
    category: "Authorization",
    scenario: "login อยู่ → ได้ข้อมูลแอดมินพร้อมบทบาท",
    prerequisites: "cookie ของ admin_id 2 · ตาราง admin มีแถว admin_id 2",
    data: "admin_id 2 (ไม่อยู่ในรายชื่อพนักงาน)",
    steps: ["เรียก currentAdmin()", "ตรวจข้อมูลที่ได้"],
    expected: "{ admin_id: 2, username: \"admin\", full_name: \"แอดมินทดสอบ\", role: \"owner\" }",
  }, async () => {
    cookieValue = await validToken(2);
    const admin = await auth.currentAdmin();
    // admin_id 2 ไม่อยู่ในรายชื่อพนักงาน (STAFF_ADMIN_IDS) → role = "owner"
    expect(admin).toEqual({ ...ADMIN_ROW, role: "owner" });
  });

  testCase(AUTH, {
    no: "08",
    category: "Authorization",
    scenario: "ค้นตาราง admin ด้วย admin_id จาก session ไม่ใช่ค่าอื่น",
    prerequisites: "cookie ของ admin_id 2",
    data: "token ของ admin_id 2",
    steps: ["เรียก currentAdmin()", "ตรวจเงื่อนไข where ที่ใช้ค้น"],
    expected: "ค้น 1 ครั้งด้วย where { admin_id: 2 }",
  }, async () => {
    cookieValue = await validToken(2);
    await auth.currentAdmin();
    expect(findAdmin).toHaveBeenCalledTimes(1);
    expect(findAdmin.mock.calls[0][0].where).toEqual({ admin_id: 2 });
  });

  testCase(AUTH, {
    no: "09",
    category: "Security",
    scenario: "ไม่ดึง password_hash ออกมา",
    prerequisites: "cookie ของ admin_id 2",
    data: "token ของ admin_id 2",
    steps: ["เรียก currentAdmin()", "ตรวจคอลัมน์ที่ select"],
    expected: "select แค่ admin_id, username, full_name ไม่มี password_hash",
  }, async () => {
    cookieValue = await validToken(2);
    await auth.currentAdmin();
    const select = findAdmin.mock.calls[0][0].select;
    expect(select).toEqual({ admin_id: true, username: true, full_name: true });
    expect(select.password_hash).toBeUndefined();
  });

  testCase(AUTH, {
    no: "10",
    category: "Authorization",
    scenario: "ไม่ได้ login → redirect และไม่ค้นฐานข้อมูล",
    prerequisites: "ไม่ได้ login",
    data: "ไม่มี cookie",
    steps: ["เรียก currentAdmin()", "ตรวจปลายทาง redirect", "ตรวจว่าไม่ค้นตาราง admin"],
    expected: "redirect ไป /admin/login และไม่ค้นฐานข้อมูล",
  }, async () => {
    await expect(auth.currentAdmin()).rejects.toThrow("REDIRECT:/admin/login");
    expect(findAdmin).not.toHaveBeenCalled();
  });

  testCase(AUTH, {
    no: "11",
    category: "Error Handling",
    scenario: "ฐานข้อมูล error → null (หน้าไม่พัง)",
    prerequisites: "cookie ของ admin_id 2 · ฐานข้อมูลล่ม",
    data: "findUnique throw \"db down\"",
    steps: ["เรียก currentAdmin()", "ตรวจค่าที่ได้"],
    expected: "null",
  }, async () => {
    cookieValue = await validToken(2);
    findAdmin.mockRejectedValue(new Error("db down"));
    expect(await auth.currentAdmin()).toBeNull();
  });
});
