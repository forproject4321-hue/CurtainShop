// ตั้งค่า Playwright: เปิดเบราว์เซอร์จริงไล่ดูหน้าแอดมินว่าแสดงผลปกติ (รันด้วย npx playwright test)
//   เทสอยู่ในโฟลเดอร์ e2e/ (แยกจาก tests/ ของ Jest ที่เทสฟังก์ชันฝั่งเซิร์ฟเวอร์)
//   ใช้ dev server ที่เปิดอยู่แล้ว (npm run dev) ถ้ายังไม่เปิด Playwright จะเปิดให้เอง
import { defineConfig, devices } from "@playwright/test";

// อ่าน SESSION_SECRET จาก .env.local ไว้ทำ cookie login (ดู e2e/admin-pages.spec.ts)
process.loadEnvFile(".env.local");

const BASE_URL = "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e-results",       // รูปจอตอนเทสพัง + รูปจอทุกหน้า
  timeout: 60_000,                  // dev server คอมไพล์หน้าแรกครั้งแรกช้า
  workers: 1,                       // ทีละหน้า ไม่ให้ dev server ทำงานหนักจนช้า
  reporter: [["list"], ["html", { outputFolder: "e2e-report", open: "never" }]],
  use: { baseURL: BASE_URL },
  // 4 ขนาดจอตามที่ร้านใช้: คอม · iPad แนวนอน · iPad แนวตั้ง · iPhone
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "ipad-landscape", use: { ...devices["iPad Mini landscape"], browserName: "chromium" } },
    { name: "ipad", use: { ...devices["iPad Mini"], browserName: "chromium" } },
    { name: "iphone", use: { ...devices["iPhone 13"], browserName: "chromium" } },
  ],
  webServer: {
    command: "npm run dev",
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
