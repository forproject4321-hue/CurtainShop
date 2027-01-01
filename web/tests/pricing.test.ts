// ทดสอบสูตรราคา (lib/pricing.ts)  รันด้วย: npm test
//   ตัวเลขที่คาดหวังทุกตัว คิดมือไว้ก่อน แล้วให้โค้ดคิดเทียบ ถ้าไม่ตรง = สูตรในโค้ดผิด
import { billedQuantity, lineTotal, missingSize, sizeText } from "@/lib/pricing";
import { testCase, testCaseEach } from "./test-case";

// เทสในไฟล์นี้ = สูตรราคาที่ใช้ตอนลูกค้ากรอกขนาด / ประเมินราคา (และใบเสนอราคาใช้สูตรเดียวกัน)
//   TODO: ยังไม่ได้เทียบเลข UC กับเล่ม (น่าจะ UC 4–5 กรอกขนาด / ประเมินราคา) → แก้ code + ref + verified: true
const PRICING = { code: "PRICE", ref: "UC ?", verified: false };

// ============================================================
// ผ้าจีบ หน่วยหลา: (กว้าง ÷ 2 + 0.15) × 2 × 2 × บาน → แปลงเมตรเป็นหลา (÷ 0.9144)
// ============================================================
describe("ผ้าม่านหน่วยหลา", () => {
  testCase(PRICING, {
    no: "01",
    category: "Pricing",
    scenario: "ผ้าหลา ขนาดปกติ 1 บาน",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "กว้าง 2, สูง 2.5, 1 บาน",
    steps: ["billedQuantity()", "lineTotal()"],
    expected: "4.6 ม. = 5.03 หลา × ฿500 = ฿2,515",
  }, () => {
    const line = { width: 2, height: 2.5, quantity: 1, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(5.03);
    expect(lineTotal(line, "หลา")).toBe(2515);
  });

  testCase(PRICING, {
    no: "02",
    category: "Pricing",
    scenario: "ผ้าหลา 3 บาน",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "กว้าง 2, สูง 2.5, 3 บาน",
    steps: ["billedQuantity()", "lineTotal()"],
    expected: "13.8 ม. = 15.09 หลา × ฿500 = ฿7,545",
  }, () => {
    const line = { width: 2, height: 2.5, quantity: 3, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(15.09);
    expect(lineTotal(line, "หลา")).toBe(7545);
  });

  testCase(PRICING, {
    no: "03",
    category: "Pricing",
    scenario: "โถงบันได สูงเกิน 3.5 ม. → ผ้า × 2",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "กว้าง 2, สูง 4, 1 บาน",
    steps: ["billedQuantity()", "lineTotal()"],
    expected: "9.2 ม. = 10.06 หลา × ฿500 = ฿5,030",
  }, () => {
    const line = { width: 2, height: 4, quantity: 1, unit_price: 500 };
    expect(billedQuantity(line, "หลา")).toBe(10.06);
    expect(lineTotal(line, "หลา")).toBe(5030);
  });

  testCase(PRICING, {
    no: "04",
    category: "Pricing",
    scenario: "สูงพอดี 3.5 ม. → ไม่ถือว่าเกิน ไม่คูณ 2",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "กว้าง 2, สูง 3.5, 1 บาน",
    steps: ["lineTotal()"],
    expected: "฿2,515 (เท่ากับสูงปกติ)",
  }, () => {
    const line = { width: 2, height: 3.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "หลา")).toBe(2515);
  });

  testCase(PRICING, {
    no: "05",
    category: "Pricing",
    scenario: "ผ้าหลา กว้าง 3 ม.",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "กว้าง 3, สูง 2.5, 1 บาน",
    steps: ["lineTotal()"],
    expected: "(1.5 + 0.15) × 4 = 6.6 ม. = 7.22 หลา × ฿500 = ฿3,610",
  }, () => {
    const line = { width: 3, height: 2.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "หลา")).toBe(3610);
  });

  testCase(PRICING, {
    no: "06",
    category: "Validation",
    scenario: "หน่วยที่พิมพ์เว้นวรรคเกินมา ก็คิดเหมือนกัน",
    prerequisites: "ผ้าราคา ฿500/หลา",
    data: "หน่วย \" หลา \", กว้าง 2, สูง 2.5, 1 บาน",
    steps: ["lineTotal()"],
    expected: "฿2,515",
  }, () => {
    const line = { width: 2, height: 2.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, " หลา ")).toBe(2515);
  });
});

// ============================================================
// หน่วยอื่น
// ============================================================
describe("หน่วยอื่น", () => {
  testCase(PRICING, {
    no: "07",
    category: "Pricing",
    scenario: "ผ้าหน่วย ตร.ม.",
    prerequisites: "ผ้าราคา ฿500/ตร.ม.",
    data: "กว้าง 2, สูง 1.5, 1 บาน",
    steps: ["lineTotal()"],
    expected: "2 × 1.5 = 3 ตร.ม. × ฿500 = ฿1,500",
  }, () => {
    const line = { width: 2, height: 1.5, quantity: 1, unit_price: 500 };
    expect(lineTotal(line, "ตร.ม.")).toBe(1500);
  });

  testCase(PRICING, {
    no: "08",
    category: "Pricing",
    scenario: "รางหน่วยเมตร",
    prerequisites: "รางราคา ฿250/เมตร",
    data: "กว้าง 2, 3 บาน",
    steps: ["lineTotal()"],
    expected: "2 ม. × 3 บาน = 6 ม. × ฿250 = ฿1,500",
  }, () => {
    const line = { width: 2, height: null, quantity: 3, unit_price: 250 };
    expect(lineTotal(line, "เมตร")).toBe(1500);
  });

  testCase(PRICING, {
    no: "09",
    category: "Pricing",
    scenario: "สินค้าหน่วยชุด (ไม่ใช้ขนาด)",
    prerequisites: "สินค้าราคา ฿100/ชุด",
    data: "5 ชุด",
    steps: ["lineTotal()"],
    expected: "5 ชุด × ฿100 = ฿500",
  }, () => {
    const line = { width: null, height: null, quantity: 5, unit_price: 100 };
    expect(lineTotal(line, "ชุด")).toBe(500);
  });

  testCase(PRICING, {
    no: "10",
    category: "Pricing",
    scenario: "ค่าจากฐานข้อมูลเป็นข้อความ ก็คิดได้",
    prerequisites: "ผ้าราคา \"500.00\"/ตร.ม.",
    data: "กว้าง \"2.00\", สูง \"1.50\", 1 บาน",
    steps: ["lineTotal()"],
    expected: "฿1,500",
  }, () => {
    const line = { width: "2.00", height: "1.50", quantity: 1, unit_price: "500.00" };
    expect(lineTotal(line, "ตร.ม.")).toBe(1500);
  });
});

// ============================================================
// ตรวจขนาดที่กรอก
// ============================================================
describe("missingSize: กรอกขนาดครบไหม", () => {
  testCase(PRICING, {
    no: "11",
    category: "Validation",
    scenario: "ผ้าหลา ไม่กรอกสูง → ไม่ครบ (ต้องใช้สูงเช็กโถงบันได)",
    prerequisites: "-",
    data: "หน่วยหลา, กว้าง 2, สูง null",
    steps: ["missingSize()"],
    expected: "true (ไม่ครบ)",
  }, () => {
    expect(missingSize({ width: 2, height: null, quantity: 1, unit_price: 500 }, "หลา")).toBe(true);
  });

  testCase(PRICING, {
    no: "12",
    category: "Validation",
    scenario: "ผ้าหลา กรอกกว้างและสูง → ครบ",
    prerequisites: "-",
    data: "หน่วยหลา, กว้าง 2, สูง 2.5",
    steps: ["missingSize()"],
    expected: "false (ครบ)",
  }, () => {
    expect(missingSize({ width: 2, height: 2.5, quantity: 1, unit_price: 500 }, "หลา")).toBe(false);
  });

  testCase(PRICING, {
    no: "13",
    category: "Validation",
    scenario: "ราง กรอกแค่กว้าง → ครบ",
    prerequisites: "-",
    data: "หน่วยเมตร, กว้าง 2, สูง null",
    steps: ["missingSize()"],
    expected: "false (ครบ)",
  }, () => {
    expect(missingSize({ width: 2, height: null, quantity: 1, unit_price: 250 }, "เมตร")).toBe(false);
  });

  testCase(PRICING, {
    no: "14",
    category: "Validation",
    scenario: "สินค้าหน่วยชุด ไม่ต้องกรอกขนาด → ครบเสมอ",
    prerequisites: "-",
    data: "หน่วยชุด, กว้าง null, สูง null",
    steps: ["missingSize()"],
    expected: "false (ครบ)",
  }, () => {
    expect(missingSize({ width: null, height: null, quantity: 1, unit_price: 100 }, "ชุด")).toBe(false);
  });
});

// ============================================================
// ข้อความขนาด (ใช้เหมือนกันทุกหน้าและทุกเอกสาร)
// ============================================================
describe("sizeText: ข้อความขนาด", () => {
  const SIZE_CASES = [
    { unit: "หลา", width: 2, height: 1.5, text: "กว้าง 2 × สูง 1.5 ม." },
    { unit: "ตร.ม.", width: "2.00", height: "2.50", text: "กว้าง 2 × สูง 2.5 ม." },
    { unit: "เมตร", width: 11, height: 0, text: "กว้าง 11 ม." },
    { unit: "เมตร", width: 11, height: null, text: "กว้าง 11 ม." },
    { unit: "ชุด", width: 0, height: 0, text: null },
  ];
  testCaseEach(PRICING, SIZE_CASES, {
    no: "20",
    category: "Display",
    scenario: "หน่วย $unit กว้าง $width สูง $height → $text",
    prerequisites: "-",
    data: "กว้าง $width สูง $height หน่วย $unit",
    steps: ["sizeText(กว้าง, สูง, หน่วย)"],
    expected: "$text",
  }, ({ unit, width, height, text }) => {
    expect(sizeText(width, height, unit)).toBe(text);
  });
});
