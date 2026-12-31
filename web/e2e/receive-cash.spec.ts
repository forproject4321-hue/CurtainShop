// เทสปุ่มรับเงินสด (Playwright): app/admin/invoices/ReceiveCashButton.tsx
//   รัน: npx playwright test e2e/receive-cash.spec.ts
//   รายการใบมาจาก DB จริง (อ่านอย่างเดียว) ส่วน POST รับเงินถูกปลอมทั้งหมด → ไม่บันทึกเงิน ไม่ส่ง LINE
//   รูปจอเก็บไว้ที่ e2e-results/receive-cash/<ขนาดจอ>/
import { test, expect, type BrowserContext } from "@playwright/test";
import { SignJWT } from "jose";

// login แบบลัด (ท่าเดียวกับ e2e/status-contracts.spec.ts)
const OWNER_ADMIN_ID = 1;
const SESSION_HOURS = 8;

async function loginAs(context: BrowserContext, adminId: number) {
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  const key = new TextEncoder().encode(process.env.SESSION_SECRET);
  const token = await new SignJWT({ admin_id: adminId, expiresAt: expiresAt.toISOString() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key);
  await context.addCookies([{ name: "admin_session", value: token, url: "http://localhost:3000" }]);
}

test("รับเงินสด: ปฏิเสธ → เห็นข้อความ, กดรัว → ยิงครั้งเดียว, สำเร็จ → ขึ้นว่ารับเงินแล้ว", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const folder = `e2e-results/receive-cash/${testInfo.project.name}`;

  // ปลอมทุก POST ใต้ /api/admin ก่อนเปิดหน้า กันหลุดไปบันทึกจริง
  const sentPaths: string[] = [];
  let answer = { status: 409, json: { error: "ลูกค้าอาจเพิ่งจ่ายผ่าน QR กรุณารอสักครู่แล้วลองใหม่" } as object };
  await page.route("**/api/admin/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sentPaths.push(new URL(route.request().url()).pathname);
    await new Promise((resolve) => setTimeout(resolve, 600)); // หน่วงให้เห็นปุ่มตอนกำลังบันทึก
    return route.fulfill(answer);
  });

  await page.goto("/admin/invoices?tab=unpaid");
  await expect(page.getByRole("heading", { name: "ใบแจ้งหนี้" })).toBeVisible();
  const openButton = page.locator("main button:visible", { hasText: "รับเงินสด" }).first();
  test.skip((await openButton.count()) === 0, "ไม่มีใบที่รอชำระ");

  await openButton.click();
  const card = page.getByRole("dialog");
  const confirmButton = card.getByRole("button", { name: "ยืนยันรับเงินสด" });

  // 1: หลังบ้านปฏิเสธ → เห็นข้อความ การ์ดยังเปิดอยู่
  await confirmButton.click();
  await expect(card.getByText("ลูกค้าอาจเพิ่งจ่ายผ่าน QR")).toBeVisible();
  await page.screenshot({ path: `${folder}/01-error.png` });

  // 2: กดรัว → ยิงครั้งเดียว ปุ่มกดไม่ได้ระหว่างรอ แล้วขึ้น "รับเงินแล้ว"
  sentPaths.length = 0;
  answer = { status: 201, json: { payment_id: 50 } };
  await confirmButton.dblclick();
  await expect(card.getByRole("button", { name: "กำลังบันทึก..." })).toBeDisabled();
  await expect(card.getByRole("heading", { name: "รับเงินแล้ว" })).toBeVisible();
  await page.screenshot({ path: `${folder}/02-done.png` });
  expect(sentPaths).toHaveLength(1);
  expect(sentPaths[0]).toMatch(/^\/api\/admin\/invoices\/\d+\/cash$/);

  // 3: กดเสร็จสิ้น → การ์ดปิด
  await card.getByRole("button", { name: "เสร็จสิ้น" }).click();
  await expect(card).toBeHidden();
});
