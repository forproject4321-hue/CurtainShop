// เลือกรางพิเศษ: หน้ากรอกขนาด → แคตตาล็อก (เฉพาะราง) → กด "ใช้รางนี้" → กลับหน้ากรอกขนาด
//   ตกลงกันไว้ใน docs/notes-rail-accessories.md (ข้อ 1) ไม่โชว์รางทุกตัวในหน้ากรอกขนาด เพราะรางมีได้เป็นร้อยรุ่น
//   ออกจากหน้ากรอกขนาดแล้วค่าที่กรอกจะหาย จึงจำไว้ใน sessionStorage ก่อนไป แล้วเอากลับมาตอนกลับ
//
// ลำดับ URL ตัวอย่าง (ผ้าม่าน product 12 หน้าต่างที่ 2 เลือกราง product 95)
//   1. /liff/catalog?pick=rail&win=2&back=/liff/catalog/12/measure      (railPickHref)
//   2. /liff/catalog/12/measure?win=2&rail=95                           (railPickedHref)
//   กดย้อนกลับโดยไม่เลือก = /liff/catalog/12/measure?win=2 (ไม่มี rail = รางเดิม)

// ============================================================
// บล็อก 1: ลิงก์ไป-กลับ
// ============================================================

// ลิงก์ไปหน้าแคตตาล็อกโหมดเลือกราง
//   railPickHref("12", 2) → "/liff/catalog?pick=rail&win=2&back=%2Fliff%2Fcatalog%2F12%2Fmeasure"
export function railPickHref(productId: string, winId: number) {
  const back = encodeURIComponent(`/liff/catalog/${productId}/measure`);
  return `/liff/catalog?pick=rail&win=${winId}&back=${back}`;
}

// ลิงก์กลับหน้ากรอกขนาด · railId = null คือกดย้อนกลับโดยไม่เลือก
//   ("/liff/catalog/12/measure", "2", 95)   → "/liff/catalog/12/measure?win=2&rail=95"
//   ("/liff/catalog/12/measure", "2", null) → "/liff/catalog/12/measure?win=2"
export function railPickedHref(back: string, winId: string, railId: number | null) {
  const target = safeBack(back);
  if (railId === null) {
    return `${target}?win=${winId}`;
  }
  return `${target}?win=${winId}&rail=${railId}`;
}

// ลิงก์กลับต้องเป็นหน้ากรอกขนาดในเว็บเราเท่านั้น (ค่ามาจาก URL ใครแก้ก็ได้ กันพาไปเว็บอื่น)
//   ^/liff/catalog/ = ขึ้นต้นด้วย /liff/catalog/   \d+ = รหัสสินค้า   /measure$ = จบด้วย /measure
//   รับ "/liff/catalog/12/measure" · ไม่รับ "https://evil.com", "//evil.com", "/liff/catalog/12/measure/../x"
const MEASURE_PATH_PATTERN = /^\/liff\/catalog\/\d+\/measure$/;
function safeBack(back: string) {
  if (MEASURE_PATH_PATTERN.test(back)) {
    return back;
  }
  return "/liff/catalog";
}

// ============================================================
// บล็อก 2: จำค่าที่กรอกไว้ระหว่างไปเลือกราง
// ============================================================
// เก็บแยกตามสินค้า เช่น "measure-draft:12"
function draftKey(productId: string) {
  return `measure-draft:${productId}`;
}

// จำกล่องหน้าต่างทั้งหมดก่อนออกไปเลือกราง
export function saveDraft<T>(productId: string, wins: T[]) {
  sessionStorage.setItem(draftKey(productId), JSON.stringify(wins));
}

// อ่านกล่องที่จำไว้ แล้วลบทิ้งเลย (ใช้ได้ครั้งเดียว) ไม่มี / อ่านไม่ได้ = null
//   ลบทิ้งเพราะ Next เก็บหน้าเก่าไว้ (cacheComponents) กลับมาหน้าเดิมทีหลังจะได้ไม่เอาค่าเก่ามาทับค่าที่ลูกค้าแก้แล้ว
//   ใช้เฉพาะตอนกลับมาจากหน้าเลือกราง (URL มี ?win=) เปิดหน้าตามปกติจะไม่เอาของเก่ามา
export function takeDraft<T>(productId: string): T[] | null {
  if (typeof window === "undefined") {
    return null; // ฝั่ง server ไม่มี sessionStorage
  }
  const saved = sessionStorage.getItem(draftKey(productId));
  if (!saved) {
    return null;
  }
  sessionStorage.removeItem(draftKey(productId));
  try {
    return JSON.parse(saved) as T[];
  } catch {
    return null;
  }
}
