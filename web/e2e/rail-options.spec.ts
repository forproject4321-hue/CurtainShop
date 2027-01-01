// เทสเลือกรางฝั่งลูกค้า (Playwright): มาตรฐาน / พิเศษ / ไม่เอาราง + ซื้อรางเดี่ยว
//   รัน: npx playwright test e2e/rail-options.spec.ts
//   สินค้าปลอมทั้งหมด (page.route) และดักตอนส่งใบ → ไม่แตะ DB จริง ไม่ส่ง LINE
//   รูปจอเก็บไว้ที่ e2e-results/rail-options/<ขนาดจอ>/
import { test, expect, type Page, type TestInfo } from "@playwright/test";

const CURTAIN = { product_id: 12, name: "ผ้าม่านทดสอบ", base_price: 500, price_unit: "ตร.ม.", image_url: null, description: null, category: "ผ้าม่าน", catalog: "ผ้าทึบแสง", tags: [], details: {} };
const STANDARD_RAIL = { ...CURTAIN, product_id: 94, name: "รางอลูมิเนียมทดสอบ", base_price: 950, price_unit: "เมตร", category: "อุปกรณ์ผ้าม่าน", tags: ["ราง"], details: { tags: ["ราง"] } };
const SPECIAL_RAIL = { ...STANDARD_RAIL, product_id: 95, name: "รางไม้สักทดสอบ", base_price: 1800, price_unit: "ชุด" };
const PRODUCTS = [CURTAIN, STANDARD_RAIL, SPECIAL_RAIL];
const ME = { display_name: "สมชาย", full_name: "สมชาย ใจดี", phone: "0812345678", address: "1 ถนนทดสอบ กรุงเทพฯ", email: "customer@example.com", details: { zip_code: "10110" } };

type SentItem = { product_id: number; width: number | null; rail_id: number | null; no_rail: boolean };

async function fakeBackend(page: Page) {
  const sent: SentItem[] = [];
  await page.route("**/api/liff/me", (route) => route.fulfill({ json: { customer: ME } }));
  await page.route("**/api/liff/catalog", (route) => route.fulfill({ json: { products: PRODUCTS } }));
  for (const product of PRODUCTS) {
    await page.route(`**/api/liff/catalog/${product.product_id}`, (route) => route.fulfill({ json: { product } }));
  }
  await page.route("**/api/liff/estimates", (route) => {
    sent.push(...route.request().postDataJSON().items);
    return route.fulfill({ status: 201, json: { estimate: { estimate_id: 999 } } });
  });
  return sent;
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: `e2e-results/rail-options/${testInfo.project.name}/${name}.png`, fullPage: true });
}

async function openCurtain(page: Page) {
  await page.goto("/liff/catalog/12/measure");
  await page.getByLabel("กว้าง (ม.)").fill("2");
  await page.getByLabel("สูง (ม.)").fill("1.5");
}

test("ไม่เอาราง → ไม่มีค่าราง และส่ง no_rail ไปหลังบ้าน", async ({ page }, testInfo) => {
  const sent = await fakeBackend(page);
  await openCurtain(page);
  await expect(page.getByRole("radio", { name: /รางมาตรฐาน/ })).toBeChecked();

  await page.getByRole("radio", { name: /ไม่เอาราง/ }).check();
  await expect(page.getByRole("radio", { name: /รางมาตรฐาน/ })).not.toBeChecked();
  await expect(page.getByText("รางอลูมิเนียมทดสอบ", { exact: true })).toHaveCount(0);
  await shot(page, testInfo, "01-no-rail");

  await page.getByRole("button", { name: "เพิ่มลงใบสรุปราคา" }).click();
  await page.goto("/liff/estimate");
  await expect(page.getByText("ผ้าม่านทดสอบ")).toBeVisible();
  await expect(page.getByText("รางอลูมิเนียมทดสอบ")).toHaveCount(0);
  await shot(page, testInfo, "02-summary-no-rail");

  await page.getByRole("button", { name: "จัดทำใบประเมินราคา" }).click();
  await page.getByRole("button", { name: "ส่งใบประเมินราคา" }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ product_id: 12, rail_id: null, no_rail: true });
});

test("เปลี่ยนใจกลับเป็นรางมาตรฐาน → มีค่ารางอีกครั้ง", async ({ page }) => {
  await fakeBackend(page);
  await openCurtain(page);
  await page.getByRole("radio", { name: /ไม่เอาราง/ }).check();
  await page.getByRole("radio", { name: /รางมาตรฐาน/ }).check();
  await expect(page.getByText("รางอลูมิเนียมทดสอบ", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "เพิ่มลงใบสรุปราคา" }).click();
  await page.goto("/liff/estimate");
  await expect(page.getByText("รางอลูมิเนียมทดสอบ")).toBeVisible();
});

test("ไม่เอาราง แล้วเปลี่ยนไปเลือกรางพิเศษ → ได้รางพิเศษ", async ({ page }, testInfo) => {
  await fakeBackend(page);
  await openCurtain(page);
  await page.getByRole("radio", { name: /ไม่เอาราง/ }).check();
  await page.getByRole("button", { name: /รางพิเศษ/ }).click();
  await page.getByText("รางไม้สักทดสอบ").click();
  await expect(page.getByRole("button", { name: "เปลี่ยน" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /ไม่เอาราง/ })).not.toBeChecked();
  await shot(page, testInfo, "03-special-rail");
});

test("ซื้อรางเดี่ยว: รางชุดใส่ตะกร้าได้ รางเมตรไปกรอกความยาวได้", async ({ page }, testInfo) => {
  await fakeBackend(page);
  await page.goto("/liff/catalog/95");
  await expect(page.getByText(/ซื้อพร้อมผ้าม่าน/)).toBeVisible();
  await shot(page, testInfo, "04-rail-product");
  await page.getByRole("button", { name: "นำสินค้าเข้าตะกร้า" }).click();

  await page.goto("/liff/catalog/94");
  await page.getByRole("link", { name: "ประเมินราคา" }).click();
  await page.getByLabel("กว้าง (ม.)").fill("3");
  await expect(page.getByRole("radio")).toHaveCount(0); // ซื้อรางเดี่ยว ไม่ต้องเลือกรางอีก
  await shot(page, testInfo, "05-rail-measure");
  await page.getByRole("button", { name: "เพิ่มลงใบสรุปราคา" }).click();

  await page.goto("/liff/estimate");
  await expect(page.getByText("รางไม้สักทดสอบ")).toBeVisible();
  await expect(page.getByText("รางอลูมิเนียมทดสอบ")).toBeVisible();
  await shot(page, testInfo, "06-summary-rails");
});

// บั๊กเดิม: เรียก add() วนทีละหน้าต่าง ตะกร้าเหลือแค่หน้าต่างสุดท้าย
for (const product of [CURTAIN, STANDARD_RAIL]) {
  test(`หลายหน้าต่างในครั้งเดียว (${product.name}) → ลงตะกร้าครบ ของเดิมไม่หาย`, async ({ page }, testInfo) => {
    const sent = await fakeBackend(page);
    await page.goto("/liff/catalog/95");
    await page.getByRole("button", { name: "นำสินค้าเข้าตะกร้า" }).click();

    await page.goto(`/liff/catalog/${product.product_id}/measure`);
    await page.getByRole("button", { name: "เพิ่มหน้าต่าง" }).click();
    for (const index of [0, 1]) {
      await page.getByLabel("กว้าง (ม.)").nth(index).fill(String(index + 1));
      if (product === CURTAIN) await page.getByLabel("สูง (ม.)").nth(index).fill("1.5");
    }
    await page.getByRole("button", { name: "เพิ่มลงใบสรุปราคา" }).click();
    await expect(page.getByText("เพิ่มลงใบสรุปราคาแล้ว")).toBeVisible();

    await page.goto("/liff/estimate");
    await page.getByRole("button", { name: "จัดทำใบประเมินราคา" }).click();
    await page.getByRole("button", { name: "ส่งใบประเมินราคา" }).click();
    await expect.poll(() => sent.length).toBe(3); // ของเดิม 1 + หน้าต่างใหม่ 2
    expect(sent).toMatchObject([
      { product_id: 95 },
      { product_id: product.product_id, width: 1 },
      { product_id: product.product_id, width: 2 },
    ]);
    await page.screenshot({ path: `e2e-results/rail-options/${testInfo.project.name}/07-sent-${product.product_id}.png` });
  });
}
