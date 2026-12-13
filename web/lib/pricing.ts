// สูตรคำนวณราคาต่อรายการ ใช้ร่วมกันทั้งหน้า LIFF, ฟอร์มแอดมิน และ API ให้ราคาตรงกันทุกที่
//   ห้ามก๊อปสูตรไปเขียนที่อื่น ถ้าร้านเปลี่ยนสูตร แก้ไฟล์นี้ไฟล์เดียว

// ============================================================
// บล็อก 1: หน่วยไหน ใช้สูตรไหน
// ============================================================
//   area   = ผ้าม่าน คิด กว้าง × สูง
//   yard   = ผ้าม่านหน่วยหลา (สูตรจากร้าน ดู calcFabricByWidth)
//   length = อุปกรณ์ คิดแค่ กว้าง
//   piece  = ของชิ้น/ชุด คิดตามจำนวน (หน่วยที่ไม่อยู่ในตารางข้างล่าง = piece หมด)
export type PriceMode = "area" | "yard" | "length" | "piece";

// หน่วยของสินค้า เช่น "ตร.ม." / "ชุด"
//   อาจเป็น null หรือ undefined ได้ เพราะบางที่ข้อมูลสินค้ายังโหลดไม่เสร็จ หรือในฐานข้อมูลไม่ได้กรอกหน่วย
type Unit = string | null | undefined;

// ตารางจับคู่ หน่วย → สูตร
const UNIT_MODE: Record<string, PriceMode> = {
  "ตร.ม.": "area",
  "ตารางเมตร": "area",
  "หลา": "yard",
  "เมตร": "length",
};

// หาสูตรจากหน่วย
//   "ตร.ม."  → "area"
//   " หลา "  → "yard"  (ตัดช่องว่างหน้า-หลังออกก่อน เผื่อแอดมินพิมพ์เว้นวรรคเกินมา)
//   "ชุด"    → "piece" (ไม่อยู่ในตาราง = คิดเป็นชิ้น)
//   null     → "piece"
export function priceMode(unit: Unit): PriceMode {
  if (unit === null || unit === undefined) {
    return "piece";
  }
  const mode = UNIT_MODE[unit.trim()];
  if (mode === undefined) {
    return "piece";
  }
  return mode;
}

// ต้องกรอกทั้งกว้างและสูงไหม
//   "ตร.ม." → true / "หลา" → true / "เมตร" → true (แก้) / "ชุด" → false
export function isAreaUnit(unit: Unit): boolean {
  const mode = priceMode(unit);
  return mode === "area" || mode === "yard";
}

// ต้องกรอกขนาดไหม (ทุกอย่างที่ไม่ใช่ชิ้น/ชุด)
//   "ตร.ม." → true / "เมตร" → true / "ชุด" → false
export function usesSize(unit: Unit): boolean {
  return priceMode(unit) !== "piece";
}


// ============================================================
// บล็อก 2: สูตรแต่ละแบบ (qty = จำนวนบาน / จำนวนชิ้น)
// ============================================================

// ปัดเป็นทศนิยม 2 ตำแหน่ง (เหมือนเงินบาท-สตางค์)
//   ต้องปัด เพราะเลขทศนิยมในคอมพิวเตอร์คูณแล้วเพี้ยนนิดๆ เช่น 0.1 × 3 = 0.30000000000000004
//   1.234 → 1.23 / 1.235 → 1.24
function r2(value: number): number {
  return Math.round(value * 100) / 100;
}

//แปลงหน่วยจากเมตรเปนหน่วยอื่นถ้ามี เพื่อคำนวณราคาต่อหน่วยให้ถูกต้อง
//   4.6 ม. → "หลา" → 4.6 ÷ 0.9144 = 5.03 หลา
//   หน่วยที่ไม่อยู่ในตาราง → คืนค่าเดิม (ถือว่าเป็นเมตร)
//   ใช้กับ ตร.ม. ไม่ได้ (เป็นพื้นที่ ไม่ใช่ความยาว)
const METERS_PER_UNIT: Record<string, number> = {
  "เมตร": 1,
  "หลา": 0.9144,   // 1 หลา = 0.9144 ม.
  "ฟุต": 0.3048,   // 1 ฟุต = 0.3048 ม.
  "นิ้ว": 0.0254,  // 1 นิ้ว = 2.54 ซม.
};
function convertFromMeters(meters: number, unit: string): number {
  const perUnit = METERS_PER_UNIT[unit];
  if (perUnit === undefined) {
    return meters;
  }
  return r2(meters / perUnit);
}


// ============================================================
// บล็อก 3: ฟังก์ชันที่หน้าอื่นเรียกใช้
// ============================================================

// 1 รายการ (1 บรรทัดในเอกสาร)
//   รับได้ทั้งตัวเลขและข้อความ เพราะค่าจากฐานข้อมูล (numeric) มักมาเป็นข้อความ เช่น "1.50"
type Line = {
  width?: number | string | null;  // กว้าง (เมตร) ไม่มี = สินค้าชิ้น/ชุด
  height?: number | string | null; // สูง (เมตร) มีเฉพาะ ตร.ม. / หลา
  quantity: number | string;       // จำนวนบาน หรือจำนวนชิ้น
  unit_price: number | string;     // ราคาต่อหน่วย (บาท)
};

//ก*ย*จำนวน ยังไม่แน่ใจ
export function areaQty(width: number, height: number, qty: number): number {
  return r2(width * height * qty);
}
// ผ้าจีบ: (width/2 + 0.15) * 2 * 2 * จำนวนบาน   กว้าง 2 ม. 1 บาน → 4.6
const TALL_HEIGHT = 3.5; //ถ้าความสูงเกิน H ผ้าจะต้องเอาไป * 2
const SLIDE_OVERLAP = 0.15; // ชักสไลด์กันแสง 15 ซม.
const PLEAT = 2;            // ลอนจีบ (ผ้า 1 ผืนใช้ 2 เท่าของความกว้าง)
const PANELS = 2;           // ผ้า 2 ผืน (ซ้าย-ขวา)
export function calcFabricByWidth(width: number, height: number, qty: number): number {
  let calc = (width / PANELS + SLIDE_OVERLAP) * PLEAT * PANELS * qty;
  if (height > TALL_HEIGHT) {
    calc = calc * 2;
  }
  return r2(calc);
}

export function lengthQty(width: number, qty: number): number {
  return r2(width * qty);
}

export function pieceQty(qty: number): number {
  return r2(qty);
}

export function billedQuantity(line: Line, priceUnit: Unit): number {
  const width = Number(line.width ?? 0);
  const height = Number(line.height ?? 0);
  const qty = Number(line.quantity);

  const mode = priceMode(priceUnit);
  if (mode === "area") {
    return areaQty(width, height, qty);
  }
  // ผ้าจีบ: สูตรได้เป็นเมตร → แปลงเป็นหน่วยที่ร้านขาย (เช่น หลา) ก่อนคิดเงิน
  //   กว้าง 2 ม. 1 บาน → 4.6 ม. → 5.03 หลา
  if (mode === "yard") {
    const fabric = calcFabricByWidth(width, height, qty);
    return convertFromMeters(fabric, (priceUnit ?? "").trim());
  }
  if (mode === "length") {
    return lengthQty(width, qty);
  }
  return pieceQty(qty);
}

// ราคารวมของรายการ = จำนวนที่คิดเงิน × ราคาต่อหน่วย
//   ผ้า ตร.ม. 3 ตร.ม. × ฿500 → 1500
export function lineTotal(line: Line, priceUnit: Unit): number {
  const quantity = billedQuantity(line, priceUnit);
  const price = Number(line.unit_price);
  return r2(quantity * price);
}

// ราคารวมของรายการที่ใช้จริงบนใบเสนอราคา (docs/notes-admin-quotation.md ข้อ 6)
//   ผ้าบางชนิดสูตรยังคิดไม่ตรงกับร้าน → แอดมินใส่ "ราคารวมของรายการ" เองได้ (ไม่แก้ราคาต่อหน่วย)
//   manualTotal มีค่า = ใช้ราคาที่ใส่ / null = สูตรปกติ (lineTotal)
//   ผ้า ฿500/หลา ระบบคิด ฿2,300 ร้านคิดจริง ฿2,800 → (line, "หลา", 2800) → 2800 · (line, "หลา", null) → 2300
export function finalLineTotal(line: Line, priceUnit: Unit, manualTotal: number | null): number {
  if (manualTotal !== null) {
    return r2(manualTotal);
  }
  return lineTotal(line, priceUnit);
}

// พื้นที่รวม / ความยาวรวม (ไว้แสดงผล เช่น "พื้นที่รวม 3.00 ตร.ม.")
//   สินค้าชิ้น/ชุด → null (ไม่มีขนาดให้แสดง)
export function lineArea(line: Line, priceUnit: Unit): number | null {
  if (!usesSize(priceUnit)) {
    return null;
  }
  return billedQuantity(line, priceUnit);
}

// ============================================================
// บล็อก 4: ค่าราง และ ค่าแรง (แยกเป็นคนละบรรทัดกับผ้าในเอกสาร)
// ============================================================
// ตัวอย่าง หน้าต่างกว้าง 2 ม. 1 บาน
//   ราง    2 ม. × ฿250 = ฿500
//   ค่าแรง  2 ม. × ฿150 = ฿300
// รางมาตรฐาน: ไม่ใช่สินค้าในแคตตาล็อก คิดจากสูตรอย่างเดียว (ชื่อ + ราคาต่อเมตร)
//   ผ้าม่านทุกรายการมีราง: ไม่เลือกรางพิเศษ = ได้รางมาตรฐาน
//   คิดแบบสินค้าหน่วย "เมตร": กว้าง × จำนวนบาน × RAIL_PRICE   กว้าง 2 ม. × 1 บาน → ฿500
//   TODO ถามร้าน: คิดรางต่อบานแบบนี้ถูกไหม
//   TODO ถามร้าน: รางมาตรฐานราคาเท่าไหร่ คิดต่อเมตรใช่ไหม (฿250 เป็นตัวเลขสมมติ)
const RAIL_PRICE = 250;   // บาท/เมตร (รางมาตรฐาน)

// รางมาตรฐาน ทำหน้าตาเหมือนสินค้า 1 ตัว จะได้คิดราคาด้วย lineTotal เหมือนรางพิเศษ
export const STANDARD_RAIL = {
  product_id: 0,           // 0 = ไม่มีในตาราง product (ไม่ใช่สินค้าจริง)
  name: "รางมาตรฐาน",
  base_price: RAIL_PRICE,
  price_unit: "เมตร",      // หน่วยเมตร = กว้าง × จำนวนบาน
};

// รางพิเศษ = สินค้าในแคตตาล็อกที่ติด tag "ราง" (ไม่ค้นจากชื่อ เพราะชื่อแก้ได้)
//   ["ราง", "ไม้"] → true / ["ผ้า"] → false / null → false
//   TODO ถามร้าน: มีรางพิเศษรุ่นไหนบ้าง ให้แอดมินติด tag "ราง" ให้ครบ
const RAIL_TAG = "ราง";
export function isRailProduct(tags: unknown): boolean {
  return Array.isArray(tags) && tags.includes(RAIL_TAG);
}
const LABOR_PRICE = 150;  // บาท/เมตร
export function railCost(width: number): number {
  return r2(width * RAIL_PRICE);
}

export function laborCost(width: number): number {
  return r2(width * LABOR_PRICE);
}
// ============================================================
// บล็อก 5: ตรวจค่าที่กรอก (Use Case 12: กรอกไม่ครบไม่บันทึก)
// ============================================================

// ขนาดยังกรอกไม่ครบไหม (true = ยังไม่ครบ ห้ามบันทึก)
//   ตร.ม. / หลา: ต้องมีกว้างและสูงมากกว่า 0
//     กว้าง 2 สูง 1.5 → false (ครบ) / กว้าง 2 สูง ว่าง → true (ไม่ครบ)
//   เมตร: ต้องมีกว้างมากกว่า 0
//   ชิ้น / ชุด: ไม่ต้องกรอกขนาด → false เสมอ
//   ค่าว่างหรือไม่ใช่ตัวเลข (NaN) เทียบ > 0 แล้วได้ false → นับว่าไม่ครบ
export function missingSize(line: Line, priceUnit: Unit): boolean {
  const width = Number(line.width);
  const height = Number(line.height);

  const mode = priceMode(priceUnit);
  if (mode === "area" || mode === "yard") {
    const hasSize = width > 0 && height > 0;
    return !hasSize;
  }
  if (mode === "length") {
    const hasWidth = width > 0;
    return !hasWidth;
  }
  return false;
}




