// ทดสอบ session แอดมิน (lib/session.ts)  รันด้วย: npm test
//   encrypt / decrypt ใช้ jose จริง + secret สำหรับเทส
//   cookie จำลองด้วย jest.fn() แล้วเช็กว่าตั้งค่าความปลอดภัยครบ (httpOnly, sameSite, อายุ 8 ชม.)

// ("server-only" ไม่ต้องจำลองเอง next/jest แทนเป็นไฟล์ว่างให้แล้ว)

import { testCase } from "./test-case";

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

// เทสในไฟล์นี้ = session ของแอดมิน (เบื้องหลัง UC 11) ไม่มี UC ตรงๆ → Additional Test
const SESSION = { code: "ADD-SES", ref: "-", verified: true };

// ============================================================
// บล็อก 1: encrypt / decrypt (สร้าง JWT แล้วอ่านกลับ)
// ============================================================
describe("encrypt / decrypt", () => {
  testCase(SESSION, {
    no: "01",
    category: "Authentication",
    scenario: "สร้าง token แล้วอ่านกลับได้ admin_id เดิม",
    prerequisites: "ตั้ง SESSION_SECRET สำหรับเทส",
    data: "admin_id 3",
    steps: ["encrypt({ admin_id: 3 })", "decrypt(token)", "ตรวจ admin_id"],
    expected: "admin_id = 3",
  }, async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const payload = await session.decrypt(token);
    expect(payload?.admin_id).toBe(3);
  });

  testCase(SESSION, {
    no: "02",
    category: "Security",
    scenario: "token หมดอายุใน 8 ชม.",
    prerequisites: "ตั้ง SESSION_SECRET สำหรับเทส",
    data: "admin_id 3",
    steps: ["encrypt()", "decrypt()", "คิด exp - iat"],
    expected: "28,800 วินาที (8 ชม.)",
  }, async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const payload = await session.decrypt(token);
    expect(Number(payload?.exp) - Number(payload?.iat)).toBe(8 * 60 * 60);
  });

  testCase(SESSION, {
    no: "03",
    category: "Security",
    scenario: "token ถูกแก้ → อ่านไม่ได้",
    prerequisites: "token ถูกต้องของ admin_id 3",
    data: "เปลี่ยนตัวอักษรแรกของลายเซ็น",
    steps: ["encrypt()", "แก้ตัวอักษรแรกของลายเซ็น", "decrypt(token ที่แก้)"],
    expected: "undefined",
  }, async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    // token = header.payload.ลายเซ็น · ไม่แก้ตัวท้ายสุด เพราะบางค่าเปลี่ยนแล้วลายเซ็นยังเท่าเดิม (เทสจะตกแบบสุ่ม)
    const [header, payload, signature] = token.split(".");
    const tampered = `${header}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    expect(await session.decrypt(tampered)).toBeUndefined();
  });

  testCase(SESSION, {
    no: "04",
    category: "Security",
    scenario: "แอบแก้ payload เป็นแอดมินอื่นแต่ใช้ลายเซ็นเดิม → อ่านไม่ได้",
    prerequisites: "token ถูกต้องของ admin_id 3",
    data: "payload ปลอม { admin_id: 1 } + ลายเซ็นเดิม",
    steps: ["encrypt()", "เปลี่ยน payload", "decrypt(token ปลอม)"],
    expected: "undefined",
  }, async () => {
    const token = await session.encrypt({ admin_id: 3, expiresAt: new Date().toISOString() });
    const [header, , signature] = token.split(".");
    const fakePayload = Buffer.from(JSON.stringify({ admin_id: 1 })).toString("base64url");
    expect(await session.decrypt(`${header}.${fakePayload}.${signature}`)).toBeUndefined();
  });

  testCase(SESSION, {
    no: "05",
    category: "Error Handling",
    scenario: "ไม่มี cookie / ข้อความมั่ว → อ่านไม่ได้ ไม่ทำให้ server พัง",
    prerequisites: "-",
    data: "undefined, \"\", \"not-a-token\"",
    steps: ["decrypt() ทีละค่า", "ตรวจค่าที่ได้"],
    expected: "undefined ทุกค่า",
  }, async () => {
    expect(await session.decrypt(undefined)).toBeUndefined();
    expect(await session.decrypt("")).toBeUndefined();
    expect(await session.decrypt("not-a-token")).toBeUndefined();
  });
});

// ============================================================
// บล็อก 2: createSession (ตั้ง cookie)
// ============================================================
describe("createSession", () => {
  testCase(SESSION, {
    no: "06",
    category: "Authentication",
    scenario: "ตั้ง cookie session ที่ข้างในเป็น token ของแอดมินคนนั้น",
    prerequisites: "-",
    data: "admin_id 5",
    steps: ["createSession(5)", "ตรวจชื่อ cookie", "decrypt ค่าใน cookie"],
    expected: "ตั้ง cookie admin_session 1 ครั้ง ข้างในเป็น admin_id 5",
  }, async () => {
    await session.createSession(5);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    const [name, token] = cookieSet.mock.calls[0];
    expect(name).toBe("admin_session");
    const payload = await session.decrypt(token);
    expect(payload?.admin_id).toBe(5);
  });

  testCase(SESSION, {
    no: "07",
    category: "Security",
    scenario: "cookie ตั้งค่าความปลอดภัยครบ",
    prerequisites: "-",
    data: "admin_id 5",
    steps: ["createSession(5)", "ตรวจตัวเลือกของ cookie"],
    expected: "httpOnly: true, sameSite: \"lax\", path: \"/\"",
  }, async () => {
    await session.createSession(5);
    const options = cookieSet.mock.calls[0][2];
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
  });

  testCase(SESSION, {
    no: "08",
    category: "Security",
    scenario: "cookie หมดอายุประมาณ 8 ชม. จากตอนนี้",
    prerequisites: "-",
    data: "admin_id 5",
    steps: ["จดเวลาตอนนี้", "createSession(5)", "เทียบเวลาหมดอายุของ cookie"],
    expected: "8 ชม. ± 1 วินาที",
  }, async () => {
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
  testCase(SESSION, {
    no: "09",
    category: "Authentication",
    scenario: "ลบ session → ลบ cookie",
    prerequisites: "-",
    data: "-",
    steps: ["deleteSession()", "ตรวจการลบ cookie"],
    expected: "ลบ cookie ชื่อ admin_session",
  }, async () => {
    await session.deleteSession();
    expect(cookieDelete).toHaveBeenCalledWith("admin_session");
  });
});
