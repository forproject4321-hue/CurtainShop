// เทสหน้าเว็บจริง (Playwright) ของงาน 22 ธ.ค. 2569: ปุ่มออกใบแจ้งหนี้มัดจำ (หน้าใบสัญญาที่ตรวจผ่านแล้ว)
//   รัน: npx playwright test e2e/invoice-button.spec.ts
//   อ่านอย่างเดียว: เปิดหน้าต่างยืนยันแล้วกด "ยกเลิก" ไม่ออกใบแจ้งหนี้จริง / ไม่ยิง FA
//   รูปจอเก็บไว้ที่ e2e-results/invoice-button/<ขนาดจอ>/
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

test("ใบสัญญาตรวจผ่านแล้ว: ปุ่มออกใบแจ้งหนี้มัดจำ + หน้าต่างยืนยัน", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const folder = `e2e-results/invoice-button/${testInfo.project.name}`;

  // หาใบสัญญาที่มีปุ่ม (ตรวจผ่านแล้ว ยังไม่ออกมัดจำ) จากหน้ารายการ
  await page.goto("/admin/contracts");
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  const contractLinks = [...new Set(hrefs.filter((href) => /^\/admin\/contracts\/\d+$/.test(href)))];
  const button = page.getByRole("button", { name: "ออกใบแจ้งหนี้มัดจำ" });

  let found = false;
  for (const href of contractLinks) {
    await page.goto(href);
    await page.waitForLoadState("networkidle");
    if (await button.isVisible()) {
      found = true;
      break;
    }
  }
  test.skip(!found, "ไม่มีใบสัญญาที่ตรวจผ่านแล้วและยังไม่ออกมัดจำ");

  await page.screenshot({ path: `${folder}/01-contract-accepted.png`, fullPage: true });

  // กดปุ่ม → หน้าต่างยืนยันขึ้น พร้อมยอดมัดจำ
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("ออกใบแจ้งหนี้มัดจำ?");
  await expect(dialog).toContainText("฿");
  await page.screenshot({ path: `${folder}/02-dialog.png` });

  // กดยกเลิก → หน้าต่างปิด ไม่ได้ออกใบแจ้งหนี้
  await dialog.getByRole("button", { name: "ยกเลิก" }).click();
  await expect(dialog).toBeHidden();
});
