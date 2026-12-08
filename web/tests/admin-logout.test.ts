// ทดสอบ API logout แอดมิน (app/api/admin/logout/route.ts)  รันด้วย: npm test
//   ใช้ lib/session.ts ตัวจริง (createSession / deleteSession)
//   cookie จำลองด้วย jest.fn() แล้วเช็กว่าตั้ง / ลบ cookie ชื่ออะไร

// ไฟล์นี้ไม่มี import บนสุด → ใส่ export {} ให้ TypeScript มองเป็นไฟล์แยก (ชื่อตัวแปรไม่ชนกับไฟล์เทสอื่น)
export {};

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

// ============================================================
// บล็อก 1: logout สำเร็จ
// ============================================================
describe("logout", () => {
  test("TC-O01 logout → 200 { ok: true }", async () => {
    const response = await logoutRoute.POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("TC-O02 logout → ลบ cookie ชื่อ admin_session 1 ครั้ง", async () => {
    await logoutRoute.POST();
    expect(cookieDelete).toHaveBeenCalledTimes(1);
    expect(cookieDelete).toHaveBeenCalledWith("admin_session");
  });

  test("TC-O03 logout ไม่ได้ตั้ง cookie ใหม่ (ไม่สร้าง session ทับ)", async () => {
    await logoutRoute.POST();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

// ============================================================
// บล็อก 2: กรณีพิเศษ
// ============================================================
describe("กรณีพิเศษ", () => {
  test("TC-O04 ยังไม่ได้ login แล้วกด logout → ยังได้ 200 (ผลเหมือนกัน คือไม่มี session)", async () => {
    // ไม่มี cookie อยู่ก่อน: cookies().delete ก็แค่ไม่มีอะไรให้ลบ
    const response = await logoutRoute.POST();
    expect(response.status).toBe(200);
  });

  test("TC-O05 กด logout 2 ครั้งติดกัน → ได้ 200 ทั้งสองครั้ง ไม่ error", async () => {
    const first = await logoutRoute.POST();
    const second = await logoutRoute.POST();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  test("TC-O06 login กับ logout ใช้ cookie ชื่อเดียวกัน (ถ้าสะกดต่างกัน logout จะลบไม่โดน)", async () => {
    await session.createSession(2); // จำลอง login
    await logoutRoute.POST();
    const setName = cookieSet.mock.calls[0][0];
    const deleteName = cookieDelete.mock.calls[0][0];
    expect(deleteName).toBe(setName);
  });

  test("TC-O07 logout รับแค่ POST ไม่มี GET (กันเว็บอื่นฝังลิงก์ / รูป ให้แอดมินหลุดออกจากระบบ)", () => {
    expect("POST" in logoutRoute).toBe(true);
    expect("GET" in logoutRoute).toBe(false);
  });
});
