// เทสออกใบกำกับภาษี + ใบเสร็จ (Playwright)
//   แอดมิน: app/admin/invoices/IssueReceiptButton.tsx + DocumentsButton.tsx
//   ลูกค้า: app/liff/documents/page.tsx (แท็บใบกำกับภาษี / ใบเสร็จ)
//   รัน: npx playwright test e2e/issue-receipt.spec.ts
//   รายการใบฝั่งแอดมินมาจาก DB จริง (อ่านอย่างเดียว) ส่วน POST ถูกปลอมทั้งหมด → ไม่ออกเอกสารใน FlowAccount ไม่ส่ง LINE
//   กฎหลังบ้าน (ใบซ้ำ / ใบค้าง / ใบถูกลบ) เทสด้วย Jest ใน tests/admin-receipts.test.ts
//   รูปจอเก็บไว้ที่ e2e-results/issue-receipt/<ขนาดจอ>/
import { test, expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { SignJWT } from "jose";

// ============================================================
// บล็อก 1: ตัวช่วย
// ============================================================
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

async function takeShot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: `e2e-results/issue-receipt/${testInfo.project.name}/${name}.png` });
}

// หน้าเว็บต้องไม่ล้นจอด้านข้าง
async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra).toBeLessThanOrEqual(0);
}

type Backend = { status: number; json: object; offline: boolean; sentBodies: unknown[] };

// ปลอมทุก POST ใต้ /api/admin ต้องเรียกก่อนเปิดหน้า กันหลุดไปออกเอกสารจริง
async function fakeBackend(page: Page): Promise<Backend> {
  const backend: Backend = { status: 200, json: { ok: true }, offline: false, sentBodies: [] };
  await page.route("**/api/admin/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    expect(new URL(route.request().url()).pathname).toBe("/api/admin/receipts");
    backend.sentBodies.push(route.request().postDataJSON());
    await new Promise((resolve) => setTimeout(resolve, 600)); // หน่วงให้เห็นปุ่มตอนกำลังออก
    if (backend.offline) return route.abort();
    return route.fulfill({ status: backend.status, json: backend.json });
  });
  return backend;
}

// เปิดแท็บ "รอออกใบเสร็จ" แล้วกดปุ่มของใบแรก
async function openIssueCard(page: Page, testInfo: TestInfo) {
  await page.goto("/admin/invoices?tab=receipt");
  await expect(page.getByRole("heading", { name: "ใบแจ้งหนี้" })).toBeVisible();
  const openButton = page.locator("main button:visible", { hasText: "ออกใบเสร็จ" }).first();
  test.skip((await openButton.count()) === 0, "ไม่มีใบที่รอออกใบเสร็จ");
  await expectNoSideScroll(page);
  await takeShot(page, testInfo, "01-list");
  await openButton.click();
  return page.getByRole("dialog");
}

// ============================================================
// บล็อก 2: แอดมินออกใบเสร็จ
// ============================================================
test("ยังไม่ login → เปิดหน้าใบแจ้งหนี้ไม่ได้", async ({ page }) => {
  await page.goto("/admin/invoices?tab=receipt");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("การ์ดตรวจข้อมูล: เห็นข้อมูลครบ ปิดโดยไม่ยืนยัน → ไม่ส่งอะไร", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const backend = await fakeBackend(page);
  const card = await openIssueCard(page, testInfo);

  await expect(card.getByRole("heading", { name: "ออกใบกำกับภาษีและใบเสร็จ" })).toBeVisible();
  for (const label of ["ลูกค้า", "เลขผู้เสียภาษี", "งวด", "วันที่รับเงิน", "วิธีชำระเงิน"]) {
    await expect(card.getByText(label, { exact: true })).toBeVisible();
  }
  await takeShot(page, testInfo, "02-card");

  await card.getByRole("button", { name: "ปิด" }).click();
  await expect(card).toBeHidden();
  expect(backend.sentBodies).toHaveLength(0);
});

test("ออกไม่สำเร็จ: แต่ละสาเหตุเห็นข้อความของตัวเอง แล้วกดใหม่ได้", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const backend = await fakeBackend(page);
  const card = await openIssueCard(page, testInfo);
  const confirmButton = card.getByRole("button", { name: "ยืนยันออกเอกสาร" });

  const errors = [
    { shot: "03-error-cancelled", status: 502, text: 'ใบกำกับภาษี INV202701010001 ถูกยกเลิกอยู่ ถ้ายกเลิกผิด ให้เปลี่ยนสถานะเป็น "รอดำเนินการ" ใน FlowAccount แล้วกดอีกครั้ง' },
    { shot: "04-error-bank", status: 409, text: "ไม่พบบัญชีธนาคารของร้านใน FlowAccount (อาจถูกลบหรือเปลี่ยน) กรุณาแก้เลขบัญชีในการตั้งค่าระบบ" },
    { shot: "05-error-rejected", status: 502, text: "ออกใบเสร็จไม่ได้ กรุณาเปิด FlowAccount ตรวจว่าใบกำกับภาษี INV202701010001 ถูกยกเลิกหรือแก้ไขอยู่ไหม แล้วกดอีกครั้ง (รหัส 70002)" },
  ];
  for (const error of errors) {
    backend.status = error.status;
    backend.json = { error: error.text };
    await confirmButton.click();
    await expect(card.getByText(error.text)).toBeVisible();
    await takeShot(page, testInfo, error.shot);
  }

  // เน็ตหลุดก่อนถึงหลังบ้าน → ข้อความสำรองของหน้าเว็บ
  backend.offline = true;
  await confirmButton.click();
  await expect(card.getByText("ออกเอกสารไม่สำเร็จ กรุณาลองใหม่")).toBeVisible();
  await takeShot(page, testInfo, "06-error-offline");

  // กลับมาปกติ กดใหม่ผ่าน ข้อความผิดพลาดหายไป
  backend.offline = false;
  backend.status = 200;
  backend.json = { ok: true };
  await confirmButton.click();
  await expect(card.getByRole("heading", { name: "ออกเอกสารแล้ว" })).toBeVisible();
  await expect(card.getByText("ออกเอกสารไม่สำเร็จ")).toBeHidden();
});

test("ออกสำเร็จ: กดรัว → ส่งครั้งเดียว, ระหว่างส่งปิดการ์ดไม่ได้, เสร็จแล้วขึ้นว่าออกเอกสารแล้ว", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  const backend = await fakeBackend(page);
  const card = await openIssueCard(page, testInfo);

  await card.getByRole("button", { name: "ยืนยันออกเอกสาร" }).dblclick();
  await expect(card.getByRole("button", { name: "กำลังออกเอกสาร..." })).toBeDisabled();
  await card.getByRole("button", { name: "ปิด" }).click(); // ต้องไม่ปิด
  await takeShot(page, testInfo, "07-sending");

  await expect(card.getByRole("heading", { name: "ออกเอกสารแล้ว" })).toBeVisible();
  await takeShot(page, testInfo, "08-done");
  expect(backend.sentBodies).toEqual([{ payment_id: expect.any(Number) }]);

  await card.getByRole("button", { name: "เสร็จสิ้น" }).click();
  await expect(card).toBeHidden();
});

// ============================================================
// บล็อก 3: แอดมินดูเอกสารที่ออกแล้ว
// ============================================================
test("ดูเอกสาร: การ์ดมีครบ 3 ใบ ลิงก์ไปถูกประเภท", async ({ page, context }, testInfo) => {
  await loginAs(context, OWNER_ADMIN_ID);
  await fakeBackend(page);
  await page.goto("/admin/invoices?tab=paid");
  const openButton = page.locator("main button:visible", { hasText: "ดูเอกสาร" }).first();
  await expect(openButton).toBeVisible();
  await expectNoSideScroll(page);
  await takeShot(page, testInfo, "09-paid-list");

  await openButton.click();
  const card = page.getByRole("dialog");
  for (const name of ["ใบแจ้งหนี้", "ใบกำกับภาษี", "ใบเสร็จรับเงิน"]) {
    await expect(card.getByText(name, { exact: true })).toBeVisible();
  }
  const links = card.getByRole("link", { name: "เปิดดู" });
  await expect(links).toHaveCount(3);
  for (const [index, docType] of ["billing-notes", "tax-invoices", "receipts"].entries()) {
    await expect(links.nth(index)).toHaveAttribute("href", new RegExp(`/api/admin/flowaccount/${docType}/\\d+/link$`));
    await expect(links.nth(index)).toHaveAttribute("target", "_blank");
  }
  await takeShot(page, testInfo, "10-documents");
});

// ============================================================
// บล็อก 4: ลูกค้าดูเอกสารใน LINE (ปลอมคำตอบของ API ทั้งหมด)
// ============================================================
const NO_DOCUMENTS = { quotations: [], invoices: [], tax_invoices: [], receipts: [], contracts: [] };
const PAPER = { created_at: "2027-01-02T03:00:00Z", amount: 4700, type: "deposit", qt_serial: "QT202612230007" };

const PAPER_TABS = [
  { type: "tax", title: "ใบกำกับภาษี", serial: "INV202612310001", empty: "ยังไม่มีใบกำกับภาษี ร้านจะออกให้หลังได้รับชำระเงิน", shot: "11-liff-tax" },
  { type: "receipts", title: "ใบเสร็จรับเงิน", serial: "RE202612310001", empty: "ยังไม่มีใบเสร็จ ร้านจะออกให้หลังได้รับชำระเงิน", shot: "12-liff-receipt" },
];

for (const tab of PAPER_TABS) {
  test(`ลูกค้าเปิดแท็บ${tab.title}: ยังไม่มีใบ → บอกว่ายังไม่มี, มีใบ → เห็นเลขที่และยอด`, async ({ page }, testInfo) => {
    let documents: object = NO_DOCUMENTS;
    await page.route("**/api/liff/me", (route) => route.fulfill({ json: { customer: { email: "customer@example.com" } } }));
    await page.route("**/api/liff/documents", (route) => route.fulfill({ json: documents }));

    await page.goto(`/liff/documents?type=${tab.type}`);
    await expect(page.getByText(tab.empty)).toBeVisible();

    documents = {
      ...NO_DOCUMENTS,
      tax_invoices: [{ ...PAPER, tax_invoice_id: 1, serial: "INV202612310001", record_id: "1001" }],
      receipts: [{ ...PAPER, receipt_id: 1, serial: "RE202612310001", record_id: "1002" }],
    };
    await page.reload();
    await expect(page.getByText(tab.serial)).toBeVisible();
    await expect(page.getByText("4,700.00")).toBeVisible();
    await expect(page.getByRole("button", { name: "ดูเอกสาร" })).toBeVisible();
    await expectNoSideScroll(page);
    await takeShot(page, testInfo, tab.shot);
  });
}
