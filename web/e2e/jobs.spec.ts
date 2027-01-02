// เทสหน้างานและสถานะงาน (Playwright): app/admin/jobs/page.tsx + JobStatusControl.tsx
//   รัน: npx playwright test e2e/jobs.spec.ts
//   อ่านข้อมูลจาก DB จริงอย่างเดียว · POST ถูกปลอมทั้งหมด → ไม่เปลี่ยนสถานะงาน ไม่ส่ง LINE
//   รูปจอเก็บไว้ที่ e2e-results/jobs/<ขนาดจอ>/
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { SignJWT } from "jose";

const OWNER_ADMIN_ID = 1;
const SESSION_HOURS = 8;

// login แบบลัด (ท่าเดียวกับ e2e/receive-cash.spec.ts)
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

// หน้าเว็บและตารางต้องไม่ล้นจอด้านข้าง
async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => {
    const boxes = [document.documentElement, ...document.querySelectorAll<HTMLElement>("main, main .overflow-x-auto")];
    return Math.max(...boxes.map((box) => box.scrollWidth - box.clientWidth));
  });
  expect(extra).toBeLessThanOrEqual(1);
}

test("ยังไม่ login → เปิดหน้างานไม่ได้", async ({ page }) => {
  await page.goto("/admin/jobs");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("ทุกแท็บเปิดได้ ไม่ล้นจอ ไม่มี error", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  for (const tab of ["all", "pending", "in_progress", "completed", "closed"]) {
    await page.goto(`/admin/jobs?tab=${tab}`);
    await page.waitForLoadState("networkidle"); // ถ่ายรูปก่อนหน้าโหลดเสร็จ = Playwright ทำให้เกิด error hydration ปลอม
    await expect(page.locator("main h2")).toHaveText("งานและสถานะงาน");
    await expectNoSideScroll(page);
    await page.screenshot({ path: `e2e-results/jobs/${testInfo.project.name}/${tab}.png` });
  }
  expect(errors).toEqual([]);
});

test("ค้นคำที่ไม่มี → บอกว่าไม่พบงาน", async ({ page, context }) => {
  await loginAs(context, OWNER_ADMIN_ID);
  await page.goto("/admin/jobs?q=zzzz");
  await expect(page.getByText('ไม่พบงานที่ตรงกับ "zzzz"')).toBeVisible();
});

// เปิดแท็บ "รอดำเนินการ" แล้วหาแถบสถานะที่มองเห็น (ตาราง/การ์ดซ่อนสลับกันตามขนาดจอ)
async function openPendingTab(page: Page) {
  await page.goto("/admin/jobs?tab=pending");
  await page.waitForLoadState("networkidle");
  const controls = page.locator("main button:visible", { hasText: "รอดำเนินการ" });
  test.skip((await controls.count()) === 0, "ไม่มีงานที่รอดำเนินการ");
  return controls;
}

test("แถบสถานะ: เลือกได้แค่ขั้นถัดไป → การ์ดยืนยันเปิดและปิดได้", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const controls = await openPendingTab(page);
  await controls.first().click();

  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitemradio")).toHaveCount(4);
  await expect(menu.getByRole("menuitemradio", { name: "กำลังดำเนินการ" })).toBeEnabled();
  await expect(menu.getByRole("menuitemradio", { name: "ดำเนินการเสร็จสิ้น" })).toBeDisabled();
  await expect(menu.getByRole("menuitemradio", { name: "ปิดงาน" })).toBeDisabled();
  await page.screenshot({ path: `e2e-results/jobs/${testInfo.project.name}/menu.png` });

  await menu.getByRole("menuitemradio", { name: "กำลังดำเนินการ" }).click();
  const card = page.getByRole("dialog");
  await expect(card.getByText("กำลังดำเนินการ")).toBeVisible();
  await page.screenshot({ path: `e2e-results/jobs/${testInfo.project.name}/card.png` });
  await card.getByRole("button", { name: "ยกเลิก" }).click();
  await expect(card).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/jobs/); // กดในแถบสถานะต้องไม่เปิดใบเสนอราคา
});

test("แถบสถานะของงานล่างสุด: เมนูไม่หลุดจอ", async ({ page, context }) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const controls = await openPendingTab(page);
  await controls.last().scrollIntoViewIfNeeded();
  await controls.last().click();
  for (const option of await page.getByRole("menuitemradio").all()) {
    await expect(option).toBeInViewport({ ratio: 1 });
  }
});

test("กดที่งาน → เปิดใบเสนอราคา", async ({ page, context }) => {
  await loginAs(context, OWNER_ADMIN_ID);
  await openPendingTab(page);
  await page.locator("main p:visible", { hasText: "มัดจำ ฿" }).first().click();
  await expect(page).toHaveURL(/\/admin\/quotations\/\d+$/);
});

test("ยืนยันเปลี่ยนสถานะ: ไม่สำเร็จ → เห็นข้อความ · สำเร็จ → การ์ดปิดและโหลดหน้าใหม่", async ({ page, context }) => {
  await loginAs(context, OWNER_ADMIN_ID);
  let status = 409;
  const sent: { path: string; body: unknown }[] = [];
  // ปลอม POST ก่อนเปิดหน้า กันหลุดไปเปลี่ยนงานจริง
  await page.route("**/api/admin/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    return route.fulfill({ status, json: status === 200 ? { status: "in_progress" } : { error: "งานนี้เปลี่ยนเป็นสถานะนี้ไม่ได้" } });
  });

  const controls = await openPendingTab(page);
  await controls.first().click();
  await page.getByRole("menuitemradio", { name: "กำลังดำเนินการ" }).click();
  const card = page.getByRole("dialog");
  await card.getByRole("button", { name: "ยืนยัน" }).click();
  await expect(card.getByText("งานนี้เปลี่ยนเป็นสถานะนี้ไม่ได้")).toBeVisible();

  status = 200;
  const refreshed = page.waitForRequest((request) => request.method() === "GET" && request.url().includes("/admin/jobs") && request.headers()["rsc"] === "1");
  await card.getByRole("button", { name: "ยืนยัน" }).click();
  await refreshed;
  await expect(card).toBeHidden();

  expect(sent).toHaveLength(2);
  expect(sent[0].path).toMatch(/^\/api\/admin\/jobs\/\d+\/status$/);
  expect(sent[0].body).toMatchObject({ nextStatus: "in_progress" });
});
