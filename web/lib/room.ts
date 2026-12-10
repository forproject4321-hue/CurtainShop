// ชื่อห้องที่ติดตั้ง (ไม่บังคับ) ใช้ร่วมกันทั้งหน้าเว็บและ server
//   ลูกค้าไม่เลือกห้องก็ส่งใบประเมินได้ → เก็บเป็นค่าว่าง (null) = "ไม่ระบุห้อง"
//   ชื่อห้องเป็นแค่ป้ายกำกับ ไม่มีผลกับราคา

// ยาวสุด 100 ตัวอักษร = ขนาดคอลัมน์ price_estimate_item.room_name varchar(100)
export const MAX_ROOM_NAME = 100;

// จำนวนห้องที่ติดตั้ง (ราคา = ยอดต่อ 1 ห้อง × จำนวนห้อง) สูงสุด 99 กันค่าผิดปกติ
//   หน้าเว็บ (ปุ่ม − / + ในหน้าใบประเมิน) และ server (POST /api/liff/estimates) ใช้ค่านี้ตัวเดียวกัน
export const MAX_ROOMS = 99;

// ปุ่มลัดตอนเพิ่มห้องใหม่ (ลูกค้าพิมพ์ชื่ออื่นเองก็ได้)
export const ROOM_SUGGESTIONS = ["ห้องนอน", "ห้องนั่งเล่น", "ห้องครัว", "ห้องทำงาน"];

// ทำชื่อห้องให้สะอาด: ตัดช่องว่างหัวท้าย / ไม่ใช่ข้อความหรือว่าง = null (ไม่ระบุห้อง)
export function cleanRoomName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name === "" ? null : name;
}
