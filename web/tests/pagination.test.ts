// ทดสอบการแบ่งหน้า (lib/pagination.ts)  รันด้วย: npm test
//   ตัวเลขที่คาดหวังคิดมือไว้ก่อน (หน้าละ 20 แถว)
import { ELLIPSIS, pageNumbers, pageRange, parsePage } from "@/lib/pagination";
import { testCase, testCaseEach } from "./test-case";

// เทสในไฟล์นี้ = แบ่งหน้าในหน้ารายการของแอดมิน ไม่มี UC ตรงๆ → Additional Test
const PAGING = { code: "ADD-PAGE", ref: "-", verified: true };

// ============================================================
// บล็อก 1: อ่านเลขหน้าจาก ?page=
// ============================================================
describe("parsePage", () => {
  testCase(PAGING, {
    no: "01",
    category: "Pagination",
    scenario: "อ่านเลขหน้าจาก ?page=3",
    prerequisites: "-",
    data: "\"3\"",
    steps: ["parsePage(\"3\")"],
    expected: "3",
  }, () => {
    expect(parsePage("3")).toBe(3);
  });

  testCaseEach(PAGING, [undefined, "0", "-2", "abc", "1.5", ""], {
    no: "02",
    category: "Validation",
    scenario: "ค่าที่ไม่ใช่จำนวนเต็มบวก → หน้า 1",
    prerequisites: "-",
    data: "undefined, \"0\", \"-2\", \"abc\", \"1.5\", \"\"",
    steps: ["parsePage() ทีละค่า"],
    expected: "1 ทุกค่า",
  }, (value) => {
    expect(parsePage(value)).toBe(1);
  });
});

// ============================================================
// บล็อก 2: ช่วงแถวที่ต้องดึง
// ============================================================
describe("pageRange", () => {
  testCase(PAGING, {
    no: "03",
    category: "Pagination",
    scenario: "45 แถว หน้า 2 → แสดงแถว 21–40",
    prerequisites: "หน้าละ 20 แถว",
    data: "45 แถว, หน้า 2",
    steps: ["pageRange(45, 2)"],
    expected: "{ page: 2, totalPages: 3, skip: 20, take: 20, from: 21, to: 40 }",
  }, () => {
    expect(pageRange(45, 2)).toEqual({ page: 2, totalPages: 3, skip: 20, take: 20, from: 21, to: 40 });
  });

  testCase(PAGING, {
    no: "04",
    category: "Pagination",
    scenario: "หน้าสุดท้ายไม่เต็ม → แสดงเท่าที่มี",
    prerequisites: "หน้าละ 20 แถว",
    data: "45 แถว, หน้า 3",
    steps: ["pageRange(45, 3)", "ตรวจ from / to"],
    expected: "แถว 41–45",
  }, () => {
    const range = pageRange(45, 3);
    expect(range.from).toBe(41);
    expect(range.to).toBe(45);
  });

  testCase(PAGING, {
    no: "05",
    category: "Validation",
    scenario: "ขอหน้าเกินจำนวนหน้า → กลับไปหน้าสุดท้าย",
    prerequisites: "หน้าละ 20 แถว",
    data: "45 แถว (3 หน้า), ขอหน้า 9",
    steps: ["pageRange(45, 9)", "ตรวจ page / skip"],
    expected: "page 3, skip 40",
  }, () => {
    expect(pageRange(45, 9).page).toBe(3);
    expect(pageRange(45, 9).skip).toBe(40);
  });

  testCase(PAGING, {
    no: "06",
    category: "Pagination",
    scenario: "ไม่มีข้อมูล → หน้า 1 จาก 1",
    prerequisites: "หน้าละ 20 แถว",
    data: "0 แถว, หน้า 1",
    steps: ["pageRange(0, 1)"],
    expected: "{ page: 1, totalPages: 1, skip: 0, take: 20, from: 0, to: 0 }",
  }, () => {
    expect(pageRange(0, 1)).toEqual({ page: 1, totalPages: 1, skip: 0, take: 20, from: 0, to: 0 });
  });

  testCase(PAGING, {
    no: "07",
    category: "Pagination",
    scenario: "จำนวนแถวพอดีหน้า → ไม่มีหน้าว่างต่อท้าย",
    prerequisites: "หน้าละ 20 แถว",
    data: "40 แถว",
    steps: ["pageRange(40, 1)", "ตรวจ totalPages"],
    expected: "2 หน้า",
  }, () => {
    expect(pageRange(40, 1).totalPages).toBe(2);
  });

  testCase(PAGING, {
    no: "08",
    category: "Performance",
    scenario: "ข้อมูลล้านแถว → ดึงจากฐานข้อมูลแค่ 20 แถว",
    prerequisites: "หน้าละ 20 แถว",
    data: "1,000,000 แถว, หน้า 50,000",
    steps: ["pageRange(1000000, 50000)", "ตรวจ take / skip / totalPages"],
    expected: "take 20, skip 999,980, 50,000 หน้า",
  }, () => {
    const range = pageRange(1_000_000, 50_000);
    expect(range.take).toBe(20);
    expect(range.skip).toBe(999_980);
    expect(range.totalPages).toBe(50_000);
  });
});

// ============================================================
// บล็อก 3: เลขหน้าบนปุ่ม
// ============================================================
describe("pageNumbers", () => {
  testCase(PAGING, {
    no: "09",
    category: "Pagination",
    scenario: "มีหน้าเดียว → ปุ่มเดียว",
    prerequisites: "-",
    data: "หน้า 1 จาก 1",
    steps: ["pageNumbers(1, 1)"],
    expected: "[1]",
  }, () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
  });

  testCase(PAGING, {
    no: "10",
    category: "Pagination",
    scenario: "หน้าน้อย ไม่ต้องย่อ",
    prerequisites: "-",
    data: "หน้า 1 จาก 3",
    steps: ["pageNumbers(1, 3)"],
    expected: "[1, 2, 3]",
  }, () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  });

  testCase(PAGING, {
    no: "11",
    category: "Pagination",
    scenario: "อยู่ตรงกลาง → ย่อทั้งสองข้าง",
    prerequisites: "-",
    data: "หน้า 6 จาก 12",
    steps: ["pageNumbers(6, 12)"],
    expected: "[1, …, 5, 6, 7, …, 12]",
  }, () => {
    expect(pageNumbers(6, 12)).toEqual([1, ELLIPSIS, 5, 6, 7, ELLIPSIS, 12]);
  });

  testCase(PAGING, {
    no: "12",
    category: "Pagination",
    scenario: "ใกล้หน้าแรก → ย่อแค่ข้างหลัง",
    prerequisites: "-",
    data: "หน้า 2 จาก 12",
    steps: ["pageNumbers(2, 12)"],
    expected: "[1, 2, 3, …, 12]",
  }, () => {
    expect(pageNumbers(2, 12)).toEqual([1, 2, 3, ELLIPSIS, 12]);
  });

  testCase(PAGING, {
    no: "13",
    category: "Pagination",
    scenario: "ข้ามแค่หน้าเดียว → ใส่เลขเลย ไม่ย่อเป็น …",
    prerequisites: "-",
    data: "หน้า 4 จาก 12",
    steps: ["pageNumbers(4, 12)"],
    expected: "[1, 2, 3, 4, 5, …, 12]",
  }, () => {
    expect(pageNumbers(4, 12)).toEqual([1, 2, 3, 4, 5, ELLIPSIS, 12]);
  });

  testCase(PAGING, {
    no: "14",
    category: "Pagination",
    scenario: "หน้าสุดท้าย → ย่อแค่ข้างหน้า",
    prerequisites: "-",
    data: "หน้า 12 จาก 12",
    steps: ["pageNumbers(12, 12)"],
    expected: "[1, …, 11, 12]",
  }, () => {
    expect(pageNumbers(12, 12)).toEqual([1, ELLIPSIS, 11, 12]);
  });
});
