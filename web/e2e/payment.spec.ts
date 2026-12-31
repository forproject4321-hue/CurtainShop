// เทสหน้าชำระเงินฝั่งลูกค้า (Playwright): app/liff/payments/[id]/page.tsx
//   รัน: npx playwright test e2e/payment.spec.ts
//   ปลอมคำตอบของ API ทั้งหมด (page.route) → ไม่แตะ DB จริง ไม่ยิง Stripe ไม่ส่ง LINE
//   กฎฝั่งหลังบ้าน (401 / 404 / 409 / ลายเซ็น webhook) เทสด้วย Jest ใน tests/ แล้ว ที่นี่ดูว่าหน้าจอทำถูกไหม
//   รูปจอเก็บไว้ที่ e2e-results/payment/<ขนาดจอ>/
import { test, expect, type Page, type Route, type TestInfo } from "@playwright/test";

// ============================================================
// บล็อก 1: หลังบ้านปลอม
// ============================================================
const PAGE_URL = "/liff/payments/5";
const QR_IMAGE = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 0h1v1H3zM2 2h1v1H2zM0 3h1v1H0zM3 3h1v1H3z"/></svg>',
);

type Backend = {
  type: string;                    // deposit / balance
  invoiceStatus: string;           // issued = จ่ายได้
  isPaid: boolean;                 // จ่ายไปแล้วก่อนเปิดหน้า
  pendingPaymentId: number | null; // QR ที่ขอค้างไว้
  email: string;                   // "" = ยังไม่กรอก
  paymentStatus: string;           // คำตอบตอนถามสถานะ: pending / paid / expired
  hasQrImage: boolean;             // false = Stripe ไม่ส่งรูปแล้ว (เพิ่งจ่าย webhook ยังไม่มา)
  secondsLeft: number;             // อายุ QR ที่เหลือ
  invoiceError: { status: number; error: string } | null; // เปิดใบไม่ได้
  requestError: { status: number; error: string } | null; // ขอ QR ไม่ได้
  offline: boolean;                // true = ถามสถานะแล้วเน็ตหลุด
  requestCount: number;            // ขอ QR ไปกี่ครั้ง
  pollCount: number;               // ถามสถานะไปกี่ครั้ง
  sentBody: unknown;               // ข้อมูลที่หน้าเว็บส่งตอนขอ QR
};

// เปลี่ยนค่าใน backend ระหว่างเทสได้ เช่น backend.paymentStatus = "paid" → รอบถามถัดไปได้ paid
async function fakeBackend(page: Page, changes: Partial<Backend> = {}): Promise<Backend> {
  const backend: Backend = {
    type: "deposit", invoiceStatus: "issued", isPaid: false, pendingPaymentId: null,
    email: "customer@example.com", paymentStatus: "pending", hasQrImage: true, secondsLeft: 600,
    invoiceError: null, requestError: null, offline: false,
    requestCount: 0, pollCount: 0, sentBody: null,
    ...changes,
  };

  function qrPart() {
    if (!backend.hasQrImage) return { qr_image: null, expires_at: secondsFromNow(backend.secondsLeft) };
    return { qr_image: QR_IMAGE, expires_at: secondsFromNow(backend.secondsLeft) };
  }

  await page.route("**/api/liff/me", (route) => route.fulfill({ json: { customer: { email: backend.email } } }));

  await page.route("**/api/liff/invoices/5", (route) => {
    if (backend.invoiceError) return failWith(route, backend.invoiceError);
    return route.fulfill({
      json: {
        invoice: {
          invoice_id: 5, type: backend.type, status: backend.invoiceStatus, amount: 6250, due_date: "2027-01-05",
          flowaccount_serial: "BL202701010001", is_paid: backend.isPaid, pending_payment_id: backend.pendingPaymentId,
        },
      },
    });
  });

  // ขอ QR
  await page.route("**/api/liff/payments", async (route) => {
    backend.requestCount += 1;
    backend.sentBody = route.request().postDataJSON();
    await new Promise((resolve) => setTimeout(resolve, 500)); // หน่วงให้เห็นปุ่มตอนกำลังสร้าง
    if (backend.requestError) return failWith(route, backend.requestError);
    return route.fulfill({ status: 201, json: { payment_id: 12, amount: 6250, ...qrPart() } });
  });

  // ถามสถานะ
  await page.route("**/api/liff/payments/12", (route) => {
    backend.pollCount += 1;
    if (backend.offline) return route.abort();
    const payment = { payment_id: 12, amount: 6250, status: backend.paymentStatus };
    if (backend.paymentStatus !== "pending") return route.fulfill({ json: payment });
    return route.fulfill({ json: { ...payment, ...qrPart() } });
  });
  return backend;
}

function failWith(route: Route, failure: { status: number; error: string }) {
  return route.fulfill({ status: failure.status, json: { error: failure.error } });
}

function secondsFromNow(seconds: number) {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

// ============================================================
// บล็อก 2: ตัวช่วย
// ============================================================
const POLL_WAIT = 10_000; // หน้าเว็บถามทุก 3 วินาที เผื่อเวลาไว้ 3 รอบ

const requestButton = (page: Page) => page.getByRole("button", { name: "ชำระด้วย QR พร้อมเพย์" });
const newQrButton = (page: Page) => page.getByRole("button", { name: "ขอ QR ใหม่" });
const qrPicture = (page: Page) => page.getByRole("img", { name: "QR พร้อมเพย์" });

// ถ่ายรูป + เช็กว่าหน้าไม่ล้นจอแนวนอน
async function shoot(page: Page, name: string, testInfo: TestInfo) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "หน้าล้นจอแนวนอน (px)").toBeLessThanOrEqual(0);
  await page.screenshot({ path: `e2e-results/payment/${testInfo.project.name}/${name}.png`, fullPage: true });
}

// ============================================================
// บล็อก 3: เส้นทางปกติ
// ============================================================
test.describe("จ่ายได้ปกติ", () => {
  test("มัดจำ: ขอ QR → รอจ่าย → จ่ายแล้ว → กลับหน้าเอกสาร", async ({ page }, testInfo) => {
    const backend = await fakeBackend(page);
    await page.goto(PAGE_URL);
    await expect(page.getByText("฿6,250").first()).toBeVisible();
    await expect(requestButton(page)).toBeEnabled();
    await shoot(page, "01-request", testInfo);

    await requestButton(page).click();
    const loadingButton = page.getByRole("button", { name: "กำลังสร้าง QR..." });
    await expect(loadingButton).toBeDisabled();
    await shoot(page, "02-creating", testInfo);

    await expect(qrPicture(page)).toBeVisible();
    await expect(page.getByText(/QR หมดอายุใน (10:00|9:\d\d)/)).toBeVisible();
    expect(backend.sentBody).toEqual({ invoice_id: 5 }); // ไม่ส่งยอดเงิน หลังบ้านดึงเอง
    await shoot(page, "03-qr", testInfo);

    backend.paymentStatus = "paid";
    await expect(page.getByText("ชำระเงินเรียบร้อย")).toBeVisible({ timeout: POLL_WAIT });
    await expect(page.getByText("ร้านได้รับค่ามัดจำแล้ว")).toBeVisible();
    await expect(qrPicture(page)).toBeHidden();
    await shoot(page, "04-paid-deposit", testInfo);

    // จ่ายแล้วต้องหยุดถาม
    const pollsWhenPaid = backend.pollCount;
    await page.waitForTimeout(3500);
    expect(backend.pollCount).toBe(pollsWhenPaid);

    await expect(page.getByRole("link", { name: "กลับไปหน้าเอกสาร" })).toHaveAttribute("href", "/liff/documents?type=invoices");
  });

  test("ยอดคงเหลือ: ข้อความหลังจ่ายไม่พูดเรื่องนัดติดตั้ง", async ({ page }, testInfo) => {
    await fakeBackend(page, { type: "balance", isPaid: true });
    await page.goto(PAGE_URL);
    await expect(page.getByText("ร้านได้รับยอดคงเหลือแล้ว")).toBeVisible();
    await expect(page.getByText("นัดวันติดตั้ง")).toBeHidden();
    await shoot(page, "05-paid-balance", testInfo);
  });

  test("เปิดใบที่จ่ายแล้ว: ไม่มีปุ่มให้จ่ายซ้ำ", async ({ page }) => {
    await fakeBackend(page, { isPaid: true });
    await page.goto(PAGE_URL);
    await expect(page.getByText("ชำระเงินเรียบร้อย")).toBeVisible();
    await expect(requestButton(page)).toBeHidden();
  });
});

// ============================================================
// บล็อก 4: เรื่องของ QR และเวลา
// ============================================================
test.describe("QR และเวลา", () => {
  test("ปิดหน้าแล้วเปิดใหม่: เห็น QR เดิม ไม่ขอใหม่", async ({ page }) => {
    const backend = await fakeBackend(page, { pendingPaymentId: 12 });
    await page.goto(PAGE_URL);
    await expect(qrPicture(page)).toBeVisible();
    expect(backend.requestCount).toBe(0);
  });

  test("เหลือไม่ถึง 1 นาที: ตัวเลขเป็นสีแดง", async ({ page }, testInfo) => {
    await fakeBackend(page, { pendingPaymentId: 12, secondsLeft: 45 });
    await page.goto(PAGE_URL);
    await expect(page.getByText(/QR หมดอายุใน 0:/)).toHaveClass(/text-red-700/);
    await shoot(page, "06-almost-expired", testInfo);
  });

  test("เวลาหมดแต่ยังไม่รู้ผล: ซ่อน QR บอกว่ากำลังตรวจสอบ → หมดอายุ → ขอใหม่ได้", async ({ page }, testInfo) => {
    const backend = await fakeBackend(page, { pendingPaymentId: 12, secondsLeft: 0 });
    await page.goto(PAGE_URL);
    await expect(page.getByText("กำลังตรวจสอบการชำระเงิน")).toBeVisible();
    await expect(qrPicture(page)).toBeHidden();
    await shoot(page, "07-checking", testInfo);

    backend.paymentStatus = "expired";
    await expect(page.getByText("QR หมดอายุแล้ว")).toBeVisible({ timeout: POLL_WAIT });
    await shoot(page, "08-expired", testInfo);

    backend.paymentStatus = "pending";
    backend.secondsLeft = 600;
    await newQrButton(page).click();
    await expect(qrPicture(page)).toBeVisible();
    expect(backend.requestCount).toBe(1);
  });

  test("จ่ายตอนวินาทีสุดท้าย: กำลังตรวจสอบ → จ่ายแล้ว (ไม่ขึ้นหมดอายุ)", async ({ page }) => {
    const backend = await fakeBackend(page, { pendingPaymentId: 12, secondsLeft: 0 });
    await page.goto(PAGE_URL);
    await expect(page.getByText("กำลังตรวจสอบการชำระเงิน")).toBeVisible();
    backend.paymentStatus = "paid";
    await expect(page.getByText("ชำระเงินเรียบร้อย")).toBeVisible({ timeout: POLL_WAIT });
  });

  test("จ่ายแล้วแต่ webhook ยังมาไม่ถึง: ห้ามขึ้นปุ่มให้จ่ายซ้ำ", async ({ page }, testInfo) => {
    const backend = await fakeBackend(page, { pendingPaymentId: 12 });
    await page.goto(PAGE_URL);
    await expect(qrPicture(page)).toBeVisible();

    backend.hasQrImage = false; // Stripe รับเงินแล้ว ไม่ส่งรูป QR มาอีก แต่ DB ยัง pending
    await expect(qrPicture(page)).toBeHidden({ timeout: POLL_WAIT });
    await expect(requestButton(page)).toBeHidden();
    await expect(page.getByText("กำลังตรวจสอบการชำระเงิน")).toBeVisible();
    await shoot(page, "09-waiting-webhook", testInfo);

    backend.paymentStatus = "paid";
    await expect(page.getByText("ชำระเงินเรียบร้อย")).toBeVisible({ timeout: POLL_WAIT });
  });
});

// ============================================================
// บล็อก 5: จ่ายไม่ได้ / มีปัญหา
// ============================================================
test.describe("จ่ายไม่ได้ / มีปัญหา", () => {
  test("กดปุ่มรัวๆ: ขอ QR แค่ครั้งเดียว", async ({ page }) => {
    const backend = await fakeBackend(page);
    await page.goto(PAGE_URL);
    await requestButton(page).dblclick();
    await expect(qrPicture(page)).toBeVisible();
    expect(backend.requestCount).toBe(1);
  });

  test("ยังไม่มีอีเมล: พาไปเพิ่มอีเมล ไม่มีปุ่มขอ QR", async ({ page }, testInfo) => {
    await fakeBackend(page, { email: "" });
    await page.goto(PAGE_URL);
    await expect(page.getByRole("link", { name: "ไปเพิ่มอีเมล" })).toHaveAttribute("href", "/liff/profile");
    await expect(requestButton(page)).toBeHidden();
    await shoot(page, "10-need-email", testInfo);
  });

  test("ใบยังจ่ายไม่ได้ (รอร้านแก้ไข): ไม่มีปุ่มขอ QR", async ({ page }, testInfo) => {
    await fakeBackend(page, { invoiceStatus: "changes_requested" });
    await page.goto(PAGE_URL);
    await expect(page.getByText("ใบแจ้งหนี้นี้ยังชำระไม่ได้")).toBeVisible();
    await expect(requestButton(page)).toBeHidden();
    await shoot(page, "11-not-payable", testInfo);
  });

  // ข้อความ error จากหลังบ้านต้องขึ้นให้ลูกค้าเห็น และกดใหม่ได้
  const requestErrors = [
    { name: "Stripe ล่ม", shot: "12-stripe-down", status: 502, error: "สร้าง QR ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" },
    { name: "เพิ่งจ่าย QR เดิมไป", shot: "13-old-qr-checking", status: 409, error: "กำลังตรวจสอบการชำระเงินเดิม กรุณารอสักครู่" },
    { name: "จ่ายไปแล้วจากอีกเครื่อง", shot: "14-already-paid", status: 409, error: "ใบนี้ชำระแล้ว" },
  ];
  for (const failure of requestErrors) {
    test(`ขอ QR ไม่สำเร็จ: ${failure.name}`, async ({ page }, testInfo) => {
      const backend = await fakeBackend(page, { requestError: failure });
      await page.goto(PAGE_URL);
      await requestButton(page).click();
      await expect(page.getByText(failure.error)).toBeVisible();
      await expect(requestButton(page)).toBeEnabled();
      await shoot(page, failure.shot, testInfo);

      // กดใหม่แล้วสำเร็จ → ข้อความ error หายไป
      backend.requestError = null;
      await requestButton(page).click();
      await expect(qrPicture(page)).toBeVisible();
      await expect(page.getByText(failure.error)).toBeHidden();
    });
  }

  test("เน็ตหลุดระหว่างรอ: QR ไม่หาย เน็ตกลับมาแล้วรู้ผลเอง", async ({ page }) => {
    const backend = await fakeBackend(page, { pendingPaymentId: 12 });
    await page.goto(PAGE_URL);
    await expect(qrPicture(page)).toBeVisible();

    backend.offline = true;
    const pollsBefore = backend.pollCount;
    await expect.poll(() => backend.pollCount, { timeout: POLL_WAIT }).toBeGreaterThan(pollsBefore);
    await expect(qrPicture(page)).toBeVisible();

    backend.offline = false;
    backend.paymentStatus = "paid";
    await expect(page.getByText("ชำระเงินเรียบร้อย")).toBeVisible({ timeout: POLL_WAIT });
  });

  const openErrors = [
    { name: "ใบของคนอื่น / ไม่มีใบนี้", shot: "15-not-found", status: 404, error: "ไม่พบใบแจ้งหนี้" },
    { name: "login LINE หมดอายุ", shot: "16-not-logged-in", status: 401, error: "ไม่สามารถเข้าสู่ระบบได้" },
  ];
  for (const failure of openErrors) {
    test(`เปิดหน้าไม่ได้: ${failure.name}`, async ({ page }, testInfo) => {
      await fakeBackend(page, { invoiceError: failure });
      await page.goto(PAGE_URL);
      await expect(page.getByText(failure.error)).toBeVisible();
      await expect(requestButton(page)).toBeHidden();
      await shoot(page, failure.shot, testInfo);
    });
  }
});
