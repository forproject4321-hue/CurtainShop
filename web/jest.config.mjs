// ตั้งค่า Jest (รันเทสด้วย npm test)
//   next/jest ตั้งค่าให้อ่านไฟล์ TypeScript ได้เอง ไม่ต้องติดตั้งตัวแปลงเพิ่ม
import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

export default createJestConfig({
  testEnvironment: "node", // เทสแค่ฟังก์ชันคำนวณ ไม่ต้องจำลองหน้าเว็บ
});
