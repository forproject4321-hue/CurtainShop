// ทดสอบการแบ่งหน้า (lib/pagination.ts)  รันด้วย: npm test
//   ตัวเลขที่คาดหวังคิดมือไว้ก่อน (หน้าละ 20 แถว)
import { ELLIPSIS, pageNumbers, pageRange, parsePage } from "@/lib/pagination";

// ============================================================
// บล็อก 1: อ่านเลขหน้าจาก ?page=
// ============================================================
describe("parsePage", () => {
  test("TC-P01 \"3\" → 3", () => {
    expect(parsePage("3")).toBe(3);
  });

  test.each([undefined, "0", "-2", "abc", "1.5", ""])("TC-P02 ค่าที่ไม่ใช่จำนวนเต็มบวก %p → หน้า 1", (value) => {
    expect(parsePage(value)).toBe(1);
  });
});

// ============================================================
// บล็อก 2: ช่วงแถวที่ต้องดึง
// ============================================================
describe("pageRange", () => {
  test("TC-P03 45 แถว หน้า 2 → ข้าม 20 เอา 20 แสดงแถว 21–40 จาก 3 หน้า", () => {
    expect(pageRange(45, 2)).toEqual({ page: 2, totalPages: 3, skip: 20, take: 20, from: 21, to: 40 });
  });

  test("TC-P04 หน้าสุดท้ายไม่เต็ม: 45 แถว หน้า 3 → แถว 41–45", () => {
    const range = pageRange(45, 3);
    expect(range.from).toBe(41);
    expect(range.to).toBe(45);
  });

  test("TC-P05 ขอหน้าเกิน (หน้า 9 จาก 3 หน้า) → กลับไปหน้าสุดท้าย", () => {
    expect(pageRange(45, 9).page).toBe(3);
    expect(pageRange(45, 9).skip).toBe(40);
  });

  test("TC-P06 ไม่มีข้อมูล (0 แถว) → หน้า 1 จาก 1 แสดง 0–0", () => {
    expect(pageRange(0, 1)).toEqual({ page: 1, totalPages: 1, skip: 0, take: 20, from: 0, to: 0 });
  });

  test("TC-P07 พอดีหน้า: 40 แถว → 2 หน้า (ไม่มีหน้า 3 ว่างๆ)", () => {
    expect(pageRange(40, 1).totalPages).toBe(2);
  });

  test("TC-P08 ข้อมูลล้านแถว หน้า 50,000 → ดึงแค่ 20 แถว (ข้าม 999,980)", () => {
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
  test("TC-P09 มีหน้าเดียว → [1]", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
  });

  test("TC-P10 หน้าน้อย ไม่ต้องย่อ: หน้า 1 จาก 3 → [1, 2, 3]", () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  });

  test("TC-P11 อยู่ตรงกลาง: หน้า 6 จาก 12 → [1, …, 5, 6, 7, …, 12]", () => {
    expect(pageNumbers(6, 12)).toEqual([1, ELLIPSIS, 5, 6, 7, ELLIPSIS, 12]);
  });

  test("TC-P12 ใกล้หน้าแรก: หน้า 2 จาก 12 → [1, 2, 3, …, 12]", () => {
    expect(pageNumbers(2, 12)).toEqual([1, 2, 3, ELLIPSIS, 12]);
  });

  test("TC-P13 ข้ามแค่หน้าเดียว ใส่เลขเลย ไม่ย่อเป็น …: หน้า 4 จาก 12 → [1, 2, 3, 4, 5, …, 12]", () => {
    expect(pageNumbers(4, 12)).toEqual([1, 2, 3, 4, 5, ELLIPSIS, 12]);
  });

  test("TC-P14 หน้าสุดท้าย: หน้า 12 จาก 12 → [1, …, 11, 12]", () => {
    expect(pageNumbers(12, 12)).toEqual([1, ELLIPSIS, 11, 12]);
  });
});
