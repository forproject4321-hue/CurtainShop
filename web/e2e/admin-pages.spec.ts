// เทสหน้าเว็บจริง (Playwright): ไล่เปิดทุกหน้าแอดมินที่มีตอนนี้ ดูว่าแสดงผลปกติไหม
//   รัน: npx playwright test  (ต้องมีข้อมูลใน DB อยู่แล้ว เทสนี้อ่านอย่างเดียว ไม่กดบันทึกอะไร)
//   ทุกหน้าเช็ก 5 เรื่อง:
//     1. เปิดได้ (ไม่ใช่ 404 / 500) และไม่เด้งไปหน้า login
//     2. ไม่มีกล่อง error ของ Next.js (เช่น "Unhandled Runtime Error")
//     3. มีหัวข้อหน้า (<h2>) แสดงอยู่
//     4. ไม่มีอะไรล้นจอจนต้องเลื่อนซ้ายขวา (สำคัญบน iPhone) รวมถึงตารางที่ต้องเลื่อนในกล่อง (คอลัมน์ท้ายจะมองไม่เห็น)
//     5. ไม่มี error ใน console ของเบราว์เซอร์
//   รูปจอทุกหน้าเก็บไว้ที่ e2e-results/pages/<ขนาดจอ>/ ไว้เปิดดูด้วยตา
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { SignJWT } from "jose";

// ============================================================
// บล็อก 1: login แบบลัด
//   ทำ cookie เหมือนที่ lib/session.ts ทำตอน login สำเร็จ (ลายเซ็นด้วย SESSION_SECRET เดียวกัน)
//   ไม่ต้องรู้รหัสผ่าน และไม่ต้องกรอกฟอร์ม login ทุกเทส
// ============================================================
const OWNER_ADMIN_ID = 1; // แอดมิน ทดสอบ (เจ้าของร้าน role = 'admin' เห็นตัวเลขเงิน)
const STAFF_ADMIN_ID = 3; // พนักงานทดสอบ (แถวนี้ในตาราง admin ต้องมี role = 'staff')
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

// ============================================================
// บล็อก 2: ตัวเช็กหน้า
// ============================================================

// ข้อความที่แปลว่าหน้าพัง (กล่อง error ของ Next.js / หน้า 404)
const ERROR_TEXT = /Unhandled Runtime Error|Application error|This page could not be found|Internal Server Error/;

// เปิดหน้า แล้วเช็ก 5 เรื่องด้านบน · name = ชื่อไฟล์รูปจอ เช่น "dashboard-month"
async function checkPage(page: Page, url: string, name: string, projectName: string) {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  const response = await page.goto(url);
  await page.waitForLoadState("networkidle");

  // 1. เปิดได้ ไม่เด้งไป login
  expect(response?.status(), `${url} ตอบ status`).toBeLessThan(400);
  expect(page.url(), `${url} เด้งไปหน้า login`).not.toContain("/admin/login");
  // 2. ไม่มีกล่อง error
  await expect(page.locator("body")).not.toContainText(ERROR_TEXT);
  // 3. มีหัวข้อหน้า
  await expect(page.locator("main h2").first()).toBeVisible();
  // 4. ไม่ล้นจอซ้ายขวา: ทั้งหน้า · กล่อง <main> ที่เลื่อนได้ของแอดมิน · ตาราง (กล่อง overflow-x-auto ที่มองเห็นอยู่)
  //   ตัวเลข = ล้นกี่ px เช่น { page: 0, main: 0, tables: [120] } = ตารางล้น 120px ต้องเลื่อนถึงจะเห็นคอลัมน์ท้าย
  const overflow = await page.evaluate(() => {
    const main = document.querySelector("main");
    const tableBoxes = Array.from(document.querySelectorAll<HTMLElement>(".overflow-x-auto"));
    const visibleBoxes = tableBoxes.filter((box) => box.offsetParent !== null);
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      main: main ? main.scrollWidth - main.clientWidth : 0,
      tables: visibleBoxes.map((box) => box.scrollWidth - box.clientWidth),
    };
  });
  expect(overflow.page, `${url} ทั้งหน้าล้นจอ (px)`).toBeLessThanOrEqual(1);
  expect(overflow.main, `${url} กล่อง main ล้นจอ (px)`).toBeLessThanOrEqual(1);
  for (const tableOverflow of overflow.tables) {
    expect(tableOverflow, `${url} ตารางล้นกล่อง (px) ต้องเลื่อนถึงจะเห็นคอลัมน์ท้าย`).toBeLessThanOrEqual(1);
  }

  await page.screenshot({ path: `e2e-results/pages/${projectName}/${name}.png`, fullPage: true });
  // 5. ไม่มี error ใน console (เช็กท้ายสุด จะได้มีรูปจอไว้ดูก่อน)
  expect(consoleErrors, `${url} มี error ใน console`).toEqual([]);
}

// หาลิงก์แรกในหน้าที่ตรงรูปแบบ เช่น /admin/quotations/12 · ไม่มี = null (DB ไม่มีข้อมูลแบบนั้น)
//   ลิงก์ซ่อนอยู่ก็นับ (ตารางซ่อนบนมือถือ แต่ลิงก์ยังอยู่ในหน้า)
async function firstLink(page: Page, url: string, pattern: RegExp): Promise<string | null> {
  await page.goto(url);
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return hrefs.find((href) => pattern.test(href)) ?? null;
}

// ============================================================
// บล็อก 3: หน้าเจ้าของร้าน (เห็นครบทุกอย่าง)
// ============================================================
test.describe("เจ้าของร้าน", () => {
  test.beforeEach(async ({ context }) => {
    await loginAs(context, OWNER_ADMIN_ID);
  });

  for (const range of ["day", "month", "year"]) {
    test(`แดชบอร์ด ${range}`, async ({ page }, testInfo) => {
      await checkPage(page, `/admin?range=${range}`, `dashboard-${range}`, testInfo.project.name);
      await expect(page.getByText("ใบเสนอราคาล่าสุด")).toBeVisible();
    });
  }

  for (const tab of ["todo", "contacted", "done", "all"]) {
    test(`ใบประเมินราคา แท็บ ${tab}`, async ({ page }, testInfo) => {
      await checkPage(page, `/admin/estimates?tab=${tab}`, `estimates-${tab}`, testInfo.project.name);
    });
  }

  for (const tab of ["all", "change", "waiting", "to_contract", "contracted", "rejected"]) {
    test(`ใบเสนอราคา แท็บ ${tab}`, async ({ page }, testInfo) => {
      await checkPage(page, `/admin/quotations?tab=${tab}`, `quotations-${tab}`, testInfo.project.name);
    });
  }

  test("ค้นหาใบประเมินราคา (คำที่ไม่มี = ข้อความว่าง ไม่พัง)", async ({ page }, testInfo) => {
    await checkPage(page, "/admin/estimates?tab=all&q=zzzz", "estimates-search-empty", testInfo.project.name);
  });

  test("รายละเอียดใบประเมินราคา", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/estimates?tab=all", /^\/admin\/estimates\/\d+$/);
    test.skip(href === null, "ยังไม่มีใบประเมินใน DB");
    await checkPage(page, href!, "estimate-detail", testInfo.project.name);
  });

  test("รายละเอียดใบเสนอราคา", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/quotations", /^\/admin\/quotations\/\d+$/);
    test.skip(href === null, "ยังไม่มีใบเสนอราคาใน DB");
    await checkPage(page, href!, "quotation-detail", testInfo.project.name);
  });

  test("ทำใบเสนอราคา (จากใบประเมินที่ติดต่อแล้ว)", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/estimates?tab=contacted", /^\/admin\/quotations\/new\?estimate_id=\d+$/);
    test.skip(href === null, "ไม่มีใบประเมินที่ติดต่อแล้วรอทำใบเสนอราคา");
    await checkPage(page, href!, "quotation-new", testInfo.project.name);
  });

  test("แก้ไขใบเสนอราคา", async ({ page }, testInfo) => {
    const href = await firstLink(page, "/admin/quotations", /^\/admin\/quotations\/\d+$/);
    test.skip(href === null, "ยังไม่มีใบเสนอราคาใน DB");
    await checkPage(page, `${href}/edit`, "quotation-edit", testInfo.project.name);
  });

  test("จัดการพนักงาน: admin เห็นเมนูและเข้าหน้าได้", async ({ page }, testInfo) => {
    await checkPage(page, "/admin/staff", "staff", testInfo.project.name);
    await expect(page.locator("main h2")).toHaveText("จัดการพนักงาน");
    // เมนูอยู่ในหน้า (มือถือ/iPad เมนูหุบอยู่ เลยนับลิงก์แทนการเช็กว่ามองเห็น)
    await expect(page.locator('a[href="/admin/staff"]')).toHaveCount(1);
  });
});

// ============================================================
// บล็อก 4: พนักงาน (เห็นแดชบอร์ดเหมือน admin แต่ไม่เห็น / เข้าไม่ได้ หน้าจัดการพนักงาน) + ยังไม่ login
// ============================================================
test("พนักงาน: แดชบอร์ดเห็นเหมือน admin แต่ไม่มีเมนูจัดการพนักงาน", async ({ page, context }, testInfo) => {
  await loginAs(context, STAFF_ADMIN_ID);
  await checkPage(page, "/admin", "dashboard-staff", testInfo.project.name);
  await expect(page.getByText("รายได้เดือนนี้")).toBeVisible();
  await expect(page.getByText("งานที่เสร็จเดือนนี้")).toBeVisible();
  await expect(page.locator('a[href="/admin/staff"]')).toHaveCount(0);
});

test("พนักงาน: พิมพ์ URL /admin/staff เอง → เด้งกลับแดชบอร์ด", async ({ page, context }, testInfo) => {
  await loginAs(context, STAFF_ADMIN_ID);
  await page.goto("/admin/staff");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator("main h2")).toHaveText("ภาพรวมธุรกิจ"); // รอแดชบอร์ดโหลดเสร็จก่อนถ่ายรูป
  await expect(page.getByText("จัดการพนักงาน")).toHaveCount(0);
  await page.screenshot({ path: `e2e-results/pages/${testInfo.project.name}/staff-blocked.png`, fullPage: true });
});

test("ยังไม่ login: เข้า /admin แล้วเด้งไปหน้า login", async ({ page }, testInfo) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบ" })).toBeVisible();
  await page.screenshot({ path: `e2e-results/pages/${testInfo.project.name}/login.png`, fullPage: true });
});
