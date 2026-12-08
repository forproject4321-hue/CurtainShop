// ทดสอบการเช็ก login แอดมิน (lib/admin-auth.ts)  รันด้วย: npm test
//   verifySession  ใช้ในหน้าเว็บ: ไม่ login → redirect ไป /admin/login
//   getSession     ใช้ใน API:   ไม่ login → null (ให้ API ตอบ 401 เอง)
//   currentAdmin   ใช้ในหน้าเว็บ: ได้ข้อมูลแอดมิน (ชื่อ) จากตาราง admin
//   token ใน cookie สร้างด้วย lib/session.ts ตัวจริง / ตาราง admin จำลองด้วย jest.fn()

// ไฟล์นี้ไม่มี import บนสุด → ใส่ export {} ให้ TypeScript มองเป็นไฟล์แยก (ชื่อตัวแปรไม่ชนกับไฟล์เทสอื่น)
export {};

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

// ============================================================
// บล็อก 1: getSession (ใช้ใน API)
// ============================================================
describe("getSession (ใช้ใน API)", () => {
  test("TC-A01 มี cookie ถูกต้องของ admin 2 → { admin_id: 2 }", async () => {
    cookieValue = await validToken(2);
    expect(await auth.getSession()).toEqual({ admin_id: 2 });
  });

  test("TC-A02 ไม่มี cookie → null (ไม่ redirect)", async () => {
    expect(await auth.getSession()).toBeNull();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  test("TC-A03 cookie ปลอม → null", async () => {
    cookieValue = "not-a-real-token";
    expect(await auth.getSession()).toBeNull();
  });
});

// ============================================================
// บล็อก 2: verifySession (ใช้ในหน้าเว็บ)
// ============================================================
describe("verifySession (ใช้ในหน้าเว็บ)", () => {
  test("TC-A04 มี cookie ถูกต้อง → ได้ admin_id และไม่ redirect", async () => {
    cookieValue = await validToken(2);
    const result = await auth.verifySession();
    expect(result.admin_id).toBe(2);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  test("TC-A05 ไม่มี cookie → redirect ไป /admin/login", async () => {
    await expect(auth.verifySession()).rejects.toThrow("REDIRECT:/admin/login");
  });

  test("TC-A06 cookie ปลอม → redirect ไป /admin/login", async () => {
    cookieValue = "not-a-real-token";
    await expect(auth.verifySession()).rejects.toThrow("REDIRECT:/admin/login");
  });
});

// ============================================================
// บล็อก 3: currentAdmin (ข้อมูลแอดมินที่ login อยู่ ใช้ใน AdminAvatar / หน้าแดชบอร์ด)
// ============================================================
describe("currentAdmin", () => {
  test("TC-A07 login อยู่ → ได้ข้อมูลแอดมิน (ชื่อ \"แอดมินทดสอบ\")", async () => {
    cookieValue = await validToken(2);
    const admin = await auth.currentAdmin();
    expect(admin).toEqual(ADMIN_ROW);
  });

  test("TC-A08 ค้นตาราง admin ด้วย admin_id จาก session (2) ไม่ใช่ค่าอื่น", async () => {
    cookieValue = await validToken(2);
    await auth.currentAdmin();
    expect(findAdmin).toHaveBeenCalledTimes(1);
    expect(findAdmin.mock.calls[0][0].where).toEqual({ admin_id: 2 });
  });

  test("TC-A09 ไม่ดึง password_hash ออกมา (เลือกแค่ admin_id, username, full_name)", async () => {
    cookieValue = await validToken(2);
    await auth.currentAdmin();
    const select = findAdmin.mock.calls[0][0].select;
    expect(select).toEqual({ admin_id: true, username: true, full_name: true });
    expect(select.password_hash).toBeUndefined();
  });

  test("TC-A10 ไม่ได้ login → redirect ไป /admin/login และไม่ค้นฐานข้อมูล", async () => {
    await expect(auth.currentAdmin()).rejects.toThrow("REDIRECT:/admin/login");
    expect(findAdmin).not.toHaveBeenCalled();
  });

  test("TC-A11 ฐานข้อมูล error → null (หน้าไม่พัง)", async () => {
    cookieValue = await validToken(2);
    findAdmin.mockRejectedValue(new Error("db down"));
    expect(await auth.currentAdmin()).toBeNull();
  });
});
