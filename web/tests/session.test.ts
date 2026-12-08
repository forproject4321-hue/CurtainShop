// ทดสอบ session แอดมิน (lib/session.ts)  รันด้วย: npm test
//   encrypt / decrypt ใช้ jose จริง + secret สำหรับเทส
//   cookie จำลองด้วย jest.fn() แล้วเช็กว่าตั้งค่าความปลอดภัยครบ (httpOnly, sameSite, อายุ 8 ชม.)

// ("server-only" ไม่ต้องจำลองเอง next/jest แทนเป็นไฟล์ว่างให้แล้ว)

// ไฟล์นี้ไม่มี import บนสุด → ใส่ export {} ให้ TypeScript มองเป็นไฟล์แยก (ชื่อตัวแปรไม่ชนกับไฟล์เทสอื่น)
export {};
const cookieSet = jest.fn();
const cookieDelete = jest.fn();
jest.mock("next/headers", () => ({
  cookies: async () => ({ set: cookieSet, delete: cookieDelete, get: jest.fn() }),
}));

// lib/session.ts อ่าน SESSION_SECRET ตอนโหลดไฟล์ → ต้องตั้งก่อน import (จึงใช้ import แบบ await ข้างล่าง)
process.env.SESSION_SECRET = "test-secret-for-jest-only-32-chars!!";

type SessionModule = typeof import("@/lib/session");
let session: SessionModule;

beforeAll(async () => {
  session = await import("@/lib/session");
});

beforeEach(() => {
  jest.clearAllMocks();
});

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

// ============================================================
// บล็อก 1: encrypt / decrypt (สร้าง JWT แล้วอ่านกลับ)
// ============================================================
describe("encrypt / decrypt", () => {
  test("TC-S01 สร้าง token แล้วอ่านกลับได้ admin_id เดิม (3 → 3)", async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const payload = await session.decrypt(token);
    expect(payload?.admin_id).toBe(3);
  });

  test("TC-S02 token หมดอายุใน 8 ชม. (exp - iat = 28,800 วินาที)", async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const payload = await session.decrypt(token);
    expect(Number(payload?.exp) - Number(payload?.iat)).toBe(8 * 60 * 60);
  });

  test("TC-S03 token ถูกแก้ (เปลี่ยนตัวอักษรท้าย) → อ่านไม่ได้ (undefined)", async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const lastChar = token.slice(-1);
    const tampered = token.slice(0, -1) + (lastChar === "A" ? "B" : "A");
    expect(await session.decrypt(tampered)).toBeUndefined();
  });

  test("TC-S04 แอบแก้ payload เป็น admin_id 1 แต่ใช้ลายเซ็นเดิม → อ่านไม่ได้", async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const [header, , signature] = token.split(".");
    const fakePayload = Buffer.from(JSON.stringify({ admin_id: 1 })).toString("base64url");
    expect(await session.decrypt(`${header}.${fakePayload}.${signature}`)).toBeUndefined();
  });

  test("TC-S05 ไม่มี cookie / ข้อความมั่ว → undefined (ไม่ทำให้ server พัง)", async () => {
    expect(await session.decrypt(undefined)).toBeUndefined();
    expect(await session.decrypt("")).toBeUndefined();
    expect(await session.decrypt("not-a-token")).toBeUndefined();
  });
});

// ============================================================
// บล็อก 2: createSession (ตั้ง cookie)
// ============================================================
describe("createSession", () => {
  test("TC-S06 ตั้ง cookie ชื่อ admin_session ที่ข้างในเป็น token ของ admin_id ที่ส่งมา", async () => {
    await session.createSession(5);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    const [name, token] = cookieSet.mock.calls[0];
    expect(name).toBe("admin_session");
    const payload = await session.decrypt(token);
    expect(payload?.admin_id).toBe(5);
  });

  test("TC-S07 cookie ตั้งค่าความปลอดภัยครบ: httpOnly, sameSite lax, path /", async () => {
    await session.createSession(5);
    const options = cookieSet.mock.calls[0][2];
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
  });

  test("TC-S08 cookie หมดอายุประมาณ 8 ชม. จากตอนนี้", async () => {
    const before = Date.now();
    await session.createSession(5);
    const expires: Date = cookieSet.mock.calls[0][2].expires;
    const msFromNow = expires.getTime() - before;
    expect(msFromNow).toBeGreaterThanOrEqual(EIGHT_HOURS_MS - 1000);
    expect(msFromNow).toBeLessThanOrEqual(EIGHT_HOURS_MS + 1000);
  });
});

// ============================================================
// บล็อก 3: deleteSession (logout)
// ============================================================
describe("deleteSession", () => {
  test("TC-S09 logout → ลบ cookie ชื่อ admin_session", async () => {
    await session.deleteSession();
    expect(cookieDelete).toHaveBeenCalledWith("admin_session");
  });
});
