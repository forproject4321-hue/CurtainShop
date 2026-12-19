// ตั้งค่า Jest (รันเทสด้วย npm test)
//   next/jest ตั้งค่าให้อ่านไฟล์ TypeScript ได้เอง ไม่ต้องติดตั้งตัวแปลงเพิ่ม
import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

const baseConfig = createJestConfig({
  testEnvironment: "node", // เทสแค่ฟังก์ชันฝั่งเซิร์ฟเวอร์ ไม่ต้องจำลองหน้าเว็บ
  // ให้ jest.mock("@/lib/...") รู้จักทางลัด @/ เหมือน tsconfig.json (@/lib/prisma → ./lib/prisma)
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  // e2e/ = เทสหน้าเว็บของ Playwright (รันด้วย npx playwright test) ไม่ใช่ของ Jest
  testPathIgnorePatterns: ["/node_modules/", "/e2e/"],
});

export default async function jestConfig() {
  const config = await baseConfig();
  // jose (ใช้ใน lib/session.ts) ส่งมาเป็นไฟล์แบบ ESM ล้วน แต่ Jest ข้ามการแปลงไฟล์ใน node_modules ทั้งหมด
  //   → เพิ่ม jose เข้าไปในรายชื่อที่ "ให้แปลง" (รายชื่อเดิมของ next/jest เริ่มด้วย geist)
  config.transformIgnorePatterns = config.transformIgnorePatterns.map((pattern) =>
    pattern.replace("(?!(geist|", "(?!(jose|geist|"),
  );
  return config;
}
