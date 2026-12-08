// แบ่งหน้ารายการ (ใช้ร่วมกันทุกหน้ารายการในหลังบ้าน) ตัวเลขล้วน ไม่ต่อฐานข้อมูล
//   ใช้คู่กับ components/admin/Pagination.tsx (ปุ่มเปลี่ยนหน้า)
//   วิธีใช้ในหน้า:
//     const range = pageRange(totalRows, parsePage(searchParams.page));
//     prisma.xxx.findMany({ ..., skip: range.skip, take: range.take })
//     <Pagination page={range.page} totalPages={range.totalPages} ... />

// จำนวนต่อหน้า (แก้ที่นี่ที่เดียว ทุกหน้าที่ใช้เปลี่ยนตาม)
//   PAGE_SIZE      = หน้าแบบตาราง แถวเตี้ย (ค่าเริ่มต้น)
//   CARD_PAGE_SIZE = หน้าแบบการ์ดใหญ่ เช่น ใบประเมินราคา (การ์ดสูง 20 ใบต้องเลื่อนยาวเกินไป)
export const PAGE_SIZE = 20;
export const CARD_PAGE_SIZE = 10;

// อ่านเลขหน้าจาก ?page= ค่าที่ไม่ใช่จำนวนเต็มบวก = หน้า 1
//   "3" → 3 · undefined → 1 · "0" → 1 · "-2" → 1 · "abc" → 1 · "1.5" → 1
export function parsePage(value: string | undefined): number {
  const page = Number(value);
  if (!Number.isSafeInteger(page) || page < 1) return 1;
  return page;
}

// หน้าที่จะแสดง + ช่วงแถวที่ต้องดึงจากฐานข้อมูล
//   (45 แถว, หน้า 2, 20 ต่อหน้า) → { page: 2, totalPages: 3, skip: 20, take: 20, from: 21, to: 40 }
//   ขอหน้าเกิน (45 แถว, หน้า 9) → กลับไปหน้าสุดท้าย { page: 3, ..., from: 41, to: 45 }
//   ไม่มีข้อมูล (0 แถว) → { page: 1, totalPages: 1, skip: 0, take: 20, from: 0, to: 0 }
export function pageRange(totalRows: number, requestedPage: number, pageSize: number = PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const skip = (page - 1) * pageSize;
  const from = totalRows === 0 ? 0 : skip + 1;
  const to = Math.min(skip + pageSize, totalRows);
  return { page, totalPages, skip, take: pageSize, from, to };
}

// ELLIPSIS = ช่อง "…" แทนเลขหน้าที่ข้ามไป
export const ELLIPSIS = "…";
// จำนวนเลขหน้าข้างๆ หน้าปัจจุบันที่แสดง (1 = แสดงหน้าก่อนและหลังอย่างละ 1)
const NEIGHBORS = 1;

// เลขหน้าที่แสดงบนปุ่ม: หน้าแรก + หน้าสุดท้าย + หน้าปัจจุบันกับข้างๆ ที่เหลือย่อเป็น "…"
//   (หน้า 1 จาก 3)   → [1, 2, 3]
//   (หน้า 6 จาก 12)  → [1, "…", 5, 6, 7, "…", 12]
//   (หน้า 2 จาก 12)  → [1, 2, 3, "…", 12]
//   (หน้า 1 จาก 1)   → [1]
export function pageNumbers(page: number, totalPages: number): (number | typeof ELLIPSIS)[] {
  const shown: (number | typeof ELLIPSIS)[] = [];
  let previous = 0;
  for (let number = 1; number <= totalPages; number++) {
    const isEdge = number === 1 || number === totalPages;
    const isNear = Math.abs(number - page) <= NEIGHBORS;
    if (!isEdge && !isNear) continue;
    // ข้ามมากกว่า 1 หน้า → ใส่ "…" · ข้ามแค่หน้าเดียว → ใส่เลขนั้นเลย (ไม่ต้องย่อ)
    if (number - previous === 2) shown.push(number - 1);
    else if (number - previous > 2) shown.push(ELLIPSIS);
    shown.push(number);
    previous = number;
  }
  return shown;
}
