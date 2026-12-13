// ทดสอบสูตรราคา (lib/pricing.ts)  รันด้วย: npm test
//   ตัวเลขที่คาดหวังทุกตัว คิดมือไว้ก่อน แล้วให้โค้ดคิดเทียบ ถ้าไม่ตรง = สูตรในโค้ดผิด
import { billedQuantity, finalLineTotal, lineTotal, missingSize } from "@/lib/pricing";

// ============================================================
// ผ้าจีบ หน่วยหลา: (กว้าง ÷ 2 + 0.15) × 2 × 2 × บาน → แปลงเมตรเป็นหลา (÷ 0.9144)
// ============================================================
describe("ผ้าม่านหน่วยหลา", () => {
  test("ปกติ: กว้าง 2 สูง 2.5 1 บาน → 4.6 ม. = 5.03 หลา × ฿500 = ฿2,515", () => {
    const line = { width: 2, height: 2.5, quantity: 1, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(5.03);
    expect(lineTotal(line, "หลา")).toBe(2515);
  });

  test("3 บาน: 13.8 ม. = 15.09 หลา × ฿500 = ฿7,545", () => {
    const line = { width: 2, height: 2.5, quantity: 3, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(15.09);
    expect(lineTotal(line, "หลา")).toBe(7545);
  });

  test("โถงบันได สูง 4 ม. (เกิน 3.5) → ผ้า × 2: 9.2 ม. = 10.06 หลา × ฿500 = ฿5,030", () => {
    const line = { width: 2, height: 4, quantity: 1, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(10.06);
    expect(lineTotal(line, "หลา")).toBe(5030);
  });

  test("สูงพอดี 3.5 ม. → ไม่ถือว่าเกิน ไม่คูณ 2", () => {
    const line = { width: 2, height: 3.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "หลา")).toBe(2515);
  });

  test("กว้าง 3: (1.5 + 0.15) × 4 = 6.6 ม. = 7.22 หลา × ฿500 = ฿3,610", () => {
    const line = { width: 3, height: 2.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "หลา")).toBe(3610);
  });

  test("หน่วยที่พิมพ์เว้นวรรคเกินมา \" หลา \" ก็คิดเหมือนกัน", () => {
    const line = { width: 2, height: 2.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, " หลา ")).toBe(2515);
  });
});

// ============================================================
// หน่วยอื่น
// ============================================================
describe("หน่วยอื่น", () => {
  test("ผ้า ตร.ม.: 2 × 1.5 = 3 ตร.ม. × ฿500 = ฿1,500", () => {
    const line = { width: 2, height: 1.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "ตร.ม.")).toBe(1500);
  });

  test("ราง เมตร: 2 ม. × 3 บาน = 6 ม. × ฿250 = ฿1,500", () => {
    const line = { width: 2, height: null, quantity: 3, unit_price: 250 };
    expect(lineTotal(line, "เมตร")).toBe(1500);
  });

  test("ชุด: 5 ชุด × ฿100 = ฿500 (ไม่ใช้ขนาด)", () => {
    const line = { width: null, height: null, quantity: 5, unit_price: 100 };
    expect(lineTotal(line, "ชุด")).toBe(500);
  });

  test("ค่าจากฐานข้อมูลเป็นข้อความ (\"2.00\") ก็คิดได้", () => {
    const line = { width: "2.00", height: "1.50", quantity: 1, unit_price: "500.00" };
    expect(lineTotal(line, "ตร.ม.")).toBe(1500);
  });
});

// ============================================================
// ตรวจขนาดที่กรอก
// ============================================================
describe("missingSize: กรอกขนาดครบไหม", () => {
  test("ผ้าหลา ไม่กรอกสูง → ไม่ครบ (ต้องใช้สูงเช็กโถงบันได)", () => {
    expect(missingSize({ width: 2, height: null, quantity: 1, unit_price: 500 }, "หลา")).toBe(true);
  });

  test("ผ้าหลา กรอกกว้างและสูง → ครบ", () => {
    expect(missingSize({ width: 2, height: 2.5, quantity: 1, unit_price: 500 }, "หลา")).toBe(false);
  });

  test("ราง กรอกแค่กว้าง → ครบ", () => {
    expect(missingSize({ width: 2, height: null, quantity: 1, unit_price: 250 }, "เมตร")).toBe(false);
  });

  test("ชุด ไม่ต้องกรอกขนาด → ครบเสมอ", () => {
    expect(missingSize({ width: null, height: null, quantity: 1, unit_price: 100 }, "ชุด")).toBe(false);
  });
});

// ============================================================
// finalLineTotal: แอดมินใส่ราคารวมเอง (ใส่ราคาเอง) → ใช้ราคานั้นแทนสูตร / ไม่ใส่ (null) → ใช้สูตรเดิม
// ============================================================
describe("finalLineTotal: ราคารวมที่แอดมินใส่เอง", () => {
  const line = { width: 2, height: 2.5, quantity: 1, unit_price: 500 };

  test("ไม่ใส่ราคาเอง (null) → ใช้สูตร = ฿2,515 (เท่ากับ lineTotal)", () => {
    expect(finalLineTotal(line, "หลา", null)).toBe(2515);
  });

  test("ใส่ราคาเอง ฿3,000 → ได้ ฿3,000 ไม่สนสูตร", () => {
    expect(finalLineTotal(line, "หลา", 3000)).toBe(3000);
  });

  test("ใส่ทศนิยมเกิน 2 ตำแหน่ง ฿1,234.567 → ปัดเป็น ฿1,234.57", () => {
    expect(finalLineTotal(line, "หลา", 1234.567)).toBe(1234.57);
  });

  test("ใส่ 0 → ได้ 0 (ฟังก์ชันไม่กันเอง หน้าฟอร์มต้องกันด้วย badManualTotal)", () => {
    expect(finalLineTotal(line, "หลา", 0)).toBe(0);
  });
});
