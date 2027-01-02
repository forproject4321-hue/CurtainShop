// เทสหน้าเว็บจริง (Playwright) ของงาน 20–21 ธ.ค. 2569: สถานะเอกสาร + ใบสัญญา + ปุ่มอนุมัติ/ไม่อนุมัติฝั่ง LINE
//   รัน: npx playwright test e2e/status-contracts.spec.ts
//   อ่านอย่างเดียว: เปิดหน้าต่างยืนยันแล้วกด "ยกเลิก" ทุกครั้ง ไม่กดบันทึก / ไม่ส่งไฟล์ / ไม่ยิง FA
//   หน้า LIFF ใช้โหมดทดสอบ (LIFF_MOCK=true ใน .env.local = ลูกค้าคนแรก)
//   รูปจอเก็บไว้ที่ e2e-results/today/<ขนาดจอ>/
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { SignJWT } from "jose";

// ============================================================
// บล็อก 1: login แบบลัด + ตัวช่วย (ท่าเดียวกับ e2e/admin-pages.spec.ts)
// ============================================================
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

// ข้อความที่แปลว่าหน้าพัง
const ERROR_TEXT = /Unhandled Runtime Error|Application error|This page could not be found|Internal Server Error/;

// เปิดหน้า → เช็กว่าไม่พัง → ถ่ายรูป · name = ชื่อไฟล์รูป
async function openAndShoot(page: Page, url: string, name: string, projectName: string) {
  const response = await page.goto(url);
  await page.waitForLoadState("networkidle");
  expect(response?.status(), `${url} ตอบ status`).toBeLessThan(400);
  await expect(page.locator("body")).not.toContainText(ERROR_TEXT);
  await shoot(page, name, projectName);
}

async function shoot(page: Page, name: string, projectName: string) {
  await page.screenshot({ path: `e2e-results/today/${projectName}/${name}.png`, fullPage: true });
}

// ลิงก์แรกในหน้าที่ตรงรูปแบบ · ไม่มี = null
async function firstLink(page: Page, url: string, pattern: RegExp): Promise<string | null> {
  await page.goto(url);
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return hrefs.find((href) => pattern.test(href)) ?? null;
}

// ============================================================
// บล็อก 2: แอดมิน · ใบเสนอราคา (แท็บตาม status + ส่งใบสัญญา)
// ============================================================
test.describe("แอดมิน", () => {
  test.beforeEach(async ({ context }) => {
    await loginAs(context, OWNER_ADMIN_ID);
  });

  test("ใบเสนอราคา: แท็บใหม่ 6 แท็บ + ป้ายสถานะ", async ({ page }, testInfo) => {
    await openAndShoot(page, "/admin/quotations", "quotations-tabs", testInfo.project.name);
    for (const label of ["ทั้งหมด", "รอแก้ไข", "รอลูกค้าอนุมัติ", "อนุมัติแล้ว รอส่งใบสัญญา", "อนุมัติแล้ว ส่งใบสัญญาแล้ว", "ลูกค้าไม่อนุมัติ"]) {
      await expect(page.getByRole("link", { name: new RegExp(label) }).first()).toBeVisible();
    }
  });

  test("ใบเสนอราคาที่อนุมัติแล้ว ยังไม่มีใบสัญญา: กล่องเขียว + หน้าต่างส่งใบสัญญา (ดูไฟล์ก่อนส่ง)", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/quotations?tab=to_contract", /^\/admin\/quotations\/\d+$/);
    test.skip(href === null, "ไม่มีใบที่อนุมัติแล้วรอส่งใบสัญญา");
    await openAndShoot(page, href!, "quotation-to-contract", testInfo.project.name);
    await expect(page.getByText("ขั้นต่อไป: ส่งใบสัญญาให้ลูกค้าเซ็น")).toBeVisible();

    // เปิดหน้าต่าง → ยังไม่เลือกไฟล์ ปุ่มส่งกดไม่ได้
    await page.getByRole("button", { name: "ส่งใบสัญญา" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "ส่งใบสัญญา" })).toBeDisabled();
    await shoot(page, "send-contract-dialog", testInfo.project.name);

    // เลือกไฟล์ PDF ทดสอบ → ชื่อไฟล์ + กรอบตัวอย่างขึ้น ปุ่มส่งกดได้
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "สัญญาทดสอบ.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"),
    });
    await expect(dialog.getByText("สัญญาทดสอบ.pdf")).toBeVisible();
    await expect(dialog.locator("iframe")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "ส่งใบสัญญา" })).toBeEnabled();
    await shoot(page, "send-contract-preview", testInfo.project.name);

    // ไม่ส่งจริง: กดยกเลิก
    await dialog.getByRole("button", { name: "ยกเลิก" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("ใบเสนอราคาที่ส่งใบสัญญาแล้ว: กล่องบอกสถานะใบสัญญา + ลิงก์", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/quotations?tab=contracted", /^\/admin\/quotations\/\d+$/);
    test.skip(href === null, "ไม่มีใบที่ส่งใบสัญญาแล้ว");
    await openAndShoot(page, href!, "quotation-contracted", testInfo.project.name);
    await expect(page.getByText("ส่งใบสัญญาแล้ว")).toBeVisible();
    await expect(page.getByRole("link", { name: "ดูใบสัญญา" })).toBeVisible();
  });

  // ============================================================
  // บล็อก 3: แอดมิน · ใบสัญญา (รายการ + รายละเอียด + ให้ลูกค้าเซ็นใหม่)
  // ============================================================
  for (const tab of ["all", "pending", "signed", "accepted"]) {
    test(`ใบสัญญา แท็บ ${tab}`, async ({ page }, testInfo) => {
      await openAndShoot(page, `/admin/contracts?tab=${tab}`, `contracts-${tab}`, testInfo.project.name);
      await expect(page.locator("main h2").first()).toHaveText("ใบสัญญาซื้อขาย");
    });
  }

  test("ใบสัญญารอตรวจ: ปุ่มให้ลูกค้าเซ็นใหม่ + หน้าต่างพิมพ์ข้อความ", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/contracts?tab=signed", /^\/admin\/contracts\/\d+$/);
    test.skip(href === null, "ไม่มีใบสัญญาที่รอตรวจ");
    await openAndShoot(page, href!, "contract-signed", testInfo.project.name);
    await expect(page.getByText("ตรวจไฟล์ทั้ง 2 ฝั่งให้ตรงกัน")).toBeVisible();

    await page.getByRole("button", { name: "ให้ลูกค้าเซ็นใหม่" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // ยังไม่พิมพ์ = ส่งไม่ได้ · พิมพ์แล้ว = ส่งได้
    await expect(dialog.getByRole("button", { name: "ส่งให้ลูกค้า" })).toBeDisabled();
    await dialog.locator("textarea").fill("ยังไม่ได้เซ็นหน้า 2");
    await expect(dialog.getByRole("button", { name: "ส่งให้ลูกค้า" })).toBeEnabled();
    await shoot(page, "contract-reject-dialog", testInfo.project.name);

    // ไม่ส่งจริง
    await dialog.getByRole("button", { name: "ยกเลิก" }).click();
    await expect(dialog).toHaveCount(0);
  });
});

// ============================================================
// บล็อก 4: ลูกค้า (LIFF) · อนุมัติ / ไม่อนุมัติ + ดูไฟล์ก่อนส่งใบสัญญา
// ============================================================
test.describe("ลูกค้า LIFF", () => {
  // หาใบเสนอราคาที่รออนุมัติของลูกค้าทดสอบ (ลูกค้าคนแรก) จากหน้าแอดมิน
  async function pendingQuotationId(page: Page, context: BrowserContext): Promise<string | null> {
    await loginAs(context, OWNER_ADMIN_ID);
    const href = await firstLink(page, "/admin/quotations?tab=waiting", /^\/admin\/quotations\/\d+$/);
    if (href === null) return null;
    return href.split("/").pop() ?? null;
  }

  test("ใบเสนอราคารออนุมัติ: ปุ่มอนุมัติ/ไม่อนุมัติ + กล่องถามยืนยันทั้งสองแบบ", async ({ page, context }, testInfo) => {
    const id = await pendingQuotationId(page, context);
    test.skip(id === null, "ไม่มีใบเสนอราคาที่รออนุมัติ");
    await openAndShoot(page, `/liff/documents/quotations/${id}`, "liff-quotation-buttons", testInfo.project.name);

    // ลิงก์เอกสาร FA เสีย = ไม่มีปุ่ม (ข้ามส่วนที่เหลือ)
    const brokenLink = await page.getByText("ยังอนุมัติไม่ได้ เพราะเปิดเอกสารไม่ได้").count();
    test.skip(brokenLink > 0, "ลิงก์เอกสาร FA ของใบนี้เปิดไม่ได้ ปุ่มเลยไม่ขึ้น");

    // กดอนุมัติ → ถามยืนยัน → ยกเลิก
    await page.getByRole("button", { name: "อนุมัติ", exact: true }).click();
    await expect(page.getByText("อนุมัติแล้วแก้ไขไม่ได้")).toBeVisible();
    await shoot(page, "liff-quotation-approve-ask", testInfo.project.name);
    await page.getByRole("button", { name: "ยกเลิก" }).click();

    // กดไม่อนุมัติ → ถามยืนยัน (แนะนำให้แจ้งแก้ไขแทน) → ยกเลิก
    await page.getByRole("button", { name: "ไม่อนุมัติ", exact: true }).click();
    await expect(page.getByText("ไม่อนุมัติแล้วเปลี่ยนใจไม่ได้", { exact: false })).toBeVisible();
    await shoot(page, "liff-quotation-reject-ask", testInfo.project.name);
    await page.getByRole("button", { name: "ยกเลิก" }).click();
    await expect(page.getByRole("button", { name: "อนุมัติ", exact: true })).toBeVisible();
  });

  test("ใบสัญญาฝั่งลูกค้า: รับเฉพาะ PDF + เห็นหน้าเอกสารก่อนส่ง", async ({ page }, testInfo) => {
    await openAndShoot(page, "/liff/documents?type=contracts", "liff-contracts", testInfo.project.name);
    const fileInput = page.locator('input[type="file"]').first();
    test.skip((await fileInput.count()) === 0, "ไม่มีใบสัญญาที่รอลูกค้าเซ็น");

    // เลือกรูป → ไม่รับ บอกให้เลือก PDF
    await fileInput.setInputFiles({ name: "เซ็นแล้ว.png", mimeType: "image/png", buffer: Buffer.from("png") });
    await expect(page.getByText("กรุณาเลือกไฟล์ PDF")).toBeVisible();

    // เลือก PDF → กรอบตัวอย่างหน้าเอกสารขึ้น (ไม่ได้กดส่ง)
    await fileInput.setInputFiles({
      name: "เซ็นแล้ว.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"),
    });
    await expect(page.getByTitle("ตัวอย่างใบสัญญาที่จะส่ง")).toBeVisible();
    await expect(page.getByText("กรุณาเลือกไฟล์ PDF")).toHaveCount(0);
    await shoot(page, "liff-contract-preview", testInfo.project.name);
  });
});
