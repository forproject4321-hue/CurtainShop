// คำนวณใบเสนอราคา + สร้าง body ของ FlowAccount ใช้ร่วมกันตอนสร้าง (POST) และแก้ไข (PUT) ใบเสนอราคา
//   แอดมินแก้ได้แค่ กว้าง / สูง / จำนวนหน้าต่างต่อห้อง (Use Case 12)
//   สินค้า ราคาต่อหน่วย (base_price) จำนวนห้อง และมัดจำ 50% ระบบกำหนดเอง
import "server-only";
import { contactFields, r2, splitVat, today } from "./documents";
import { billedQuantity, isAreaUnit, lineTotal, missingSize, sizeText, STANDARD_RAIL_PRODUCT_ID, usesSize } from "./pricing";
import { MAX_QTY } from "./quantity";
import { prisma } from "./prisma";
import { cleanRoomName } from "./room";
import type { Buyer } from "@/components/liff/BuyerInfo";

// ช่องใน quotation.details (JSON) · ใช้ type นี้ที่เดียวทุกหน้า (อย่าเขียน type ของ details แยกเอง)
//   เขียนโดย: POST /api/admin/quotations (สร้าง) · PUT /api/admin/quotations/{id} (แก้) · LIFF request-change (ลูกค้าแจ้งแก้)
export type QuotationDetails = {
  customer: Buyer & { fa_contact_id?: number | null };            // ลูกค้าบนเอกสาร (สำเนาตอนออกใบ) + id รายชื่อใน FA
  project_name?: string | null;                                   // ชื่องาน
  want_tax_invoice?: boolean;                                     // ลูกค้าขอใบกำกับภาษี
  // ลูกค้าแจ้งแก้ไข: ย้ายไปคอลัมน์ quotation.status + quotation.change_request_note แล้ว (20 ธ.ค. 2569)
};

const DEPOSIT_RATE = 0.5; // มัดจำ 50% ของยอดรวม

// หมายเหตุท้ายใบเสนอราคา (ตามใบของร้าน) ร้านเปลี่ยนเงื่อนไขเมื่อไหร่ แก้ตรงนี้ที่เดียว
const QUOTE_VALID_DAYS = 30; // ยืนราคากี่วัน นับจากวันที่เสนอราคา
const DELIVERY_DAYS = 90;    // ส่งมอบงาน / ส่งของภายในกี่วัน
export const SHOP_REMARKS = [
  "1. ราคาข้างต้นเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว",
  `2. กำหนดยืนราคา ${QUOTE_VALID_DAYS} วัน นับจากวันที่เสนอราคา`,
  `3. ส่งมอบงาน/ส่งของ ${DELIVERY_DAYS} วัน`,
];

// แถวสินค้าจากฐานข้อมูล (price_estimate_item หรือ quotation_item join product)
export type SourceRow = {
  id: number; product_id: number; width: string | number | null; height: string | number | null; quantity: number;
  name: string; base_price: string | number; price_unit: string; product_details: Record<string, unknown> | null;
  room_name?: string | null; // ชื่อห้อง เช่น "ห้องนอน" (ใบเสนอราคา) ไม่มี = ไม่ระบุห้อง
};
export type SizeEdit = { width?: number | null; height?: number | null; quantity?: number };

// 1 รายการที่คิดราคาแล้ว
export type PricedItem = {
  id: number;
  product_id: number;
  product: SourceRow;     // ข้อมูลสินค้าทั้งแถว (ชื่อ หน่วย ฯลฯ)
  width: number | null;   // กว้าง (ม.) ชิ้น/ชุด = null
  height: number | null;  // สูง (ม.) มีเฉพาะ ตร.ม. / หลา
  quantity: number;       // = windows (lib/pricing.ts ใช้ชื่อ quantity)
  windows: number;        // จำนวนหน้าต่างต่อ 1 ห้อง
  unit_price: number;     // ราคาต่อหน่วย (บาท)
  roomTotal: number;      // ยอดของรายการนี้ ต่อ 1 ห้อง
  total: number;          // ยอดของรายการนี้ รวมทุกห้อง
};

// ============================================================
// คิดราคาทั้งใบ (ใช้ตอนลูกค้าส่งใบประเมินราคา: app/api/liff/estimates/route.ts)
// ============================================================
//   rows      = รายการสินค้า
//   edits     = ค่าที่แอดมินแก้ (key = id ของแถว) ไม่มีการแก้ = ส่ง new Map() มา
//   roomCount = จำนวนห้อง (ทุกห้องใช้รายการเดียวกัน)
// ได้กลับไป
//   ข้อมูลไม่ครบ → { items, error: "ข้อความ" }  (Use Case 12 Alternate Flow)
//   ครบ          → { items, error: null, ยอดต่อห้อง, ยอดรวม, ก่อน VAT, VAT, มัดจำ }
// ตัวอย่าง ผ้า ตร.ม. กว้าง 2 สูง 1.5 1 หน้าต่าง ฿500 จำนวน 2 ห้อง (ราคาร้านรวม VAT แล้ว)
//   ยอดต่อห้อง 1,500 → รวม 3,000 → ก่อน VAT 2,803.74 + VAT 196.26 → มัดจำ 1,500
export function priceItems(rows: SourceRow[], edits: Map<number, SizeEdit>, roomCount: number) {
  // ---------- ขั้น 1: คิดราคาทีละรายการ ----------
  const items: PricedItem[] = [];
  for (const row of rows) {
    const edit = edits.get(row.id); // undefined = แอดมินไม่ได้แก้แถวนี้

    // กว้าง: ชิ้น/ชุด ไม่ใช้ = null / แอดมินแก้มา = ใช้ค่าที่แก้ / ไม่ได้แก้ = ใช้ค่าเดิม
    let width: number | null = null;
    if (usesSize(row.price_unit)) {
      if (edit !== undefined && edit.width !== undefined) {
        width = edit.width;
      } else if (row.width !== null) {
        width = Number(row.width);
      }
    }

    // สูง: ใช้เฉพาะผ้าม่าน (ตร.ม. / หลา) หลักเดียวกับกว้าง
    let height: number | null = null;
    if (isAreaUnit(row.price_unit)) {
      if (edit !== undefined && edit.height !== undefined) {
        height = edit.height;
      } else if (row.height !== null) {
        height = Number(row.height);
      }
    }

    // จำนวนหน้าต่างต่อห้อง: แอดมินแก้มา = ใช้ค่าที่แก้ / ไม่ได้แก้ = ใช้ค่าเดิม
    let windows = Number(row.quantity);
    if (edit !== undefined && edit.quantity !== undefined) {
      windows = Number(edit.quantity);
    }

    const unitPrice = Number(row.base_price);
    const line = { width: width, height: height, quantity: windows, unit_price: unitPrice };
    const roomTotal = lineTotal(line, row.price_unit); // สูตรราคาอยู่ใน lib/pricing.ts ที่เดียว

    items.push({
      id: row.id,
      product_id: row.product_id,
      product: row,
      width: width,
      height: height,
      quantity: windows,
      windows: windows,
      unit_price: unitPrice,
      roomTotal: roomTotal,
      total: r2(roomTotal * roomCount),
    });
  }

  // ---------- ขั้น 2: ตรวจจำนวน (ต้องเป็นเลขเต็ม 1 ถึง MAX_QTY) ----------
  //   บอกชื่อสินค้าที่ผิดทุกตัว เช่น "จำนวนหน้าต่างต้องเป็นจำนวนเต็ม 1–99: ผ้าม่าน A, ราง B"
  //   หน้าเว็บจำกัด 99 ไว้แล้ว ตรวจซ้ำกันคนยิง API ตรง (เช่น ส่งจำนวน 100000 มา)
  // รายการที่จำนวนผิด (ไม่ใช่เลขเต็ม, น้อยกว่า 1 หรือเกิน MAX_QTY)
  const badQtyItems = items.filter((item) => !Number.isInteger(item.windows) || item.windows < 1 || item.windows > MAX_QTY);
  
  // ชื่อสินค้าของรายการพวกนั้น เช่น ["ผ้าม่าน A", "ราง B"]
  const badQtyNames = badQtyItems.map((item) => item.product.name);

  if (badQtyNames.length > 0) {
    return { items, error: `จำนวนหน้าต่างต้องเป็นจำนวนเต็ม 1–${MAX_QTY}: ${badQtyNames.join(", ")}` };
  }

  // ---------- ขั้น 3: ตรวจขนาด (ต้องครบตามหน่วย) ----------
  //   บอกให้ตรงหน่วย เช่น "กรุณากรอกขนาดให้ครบ: ผ้าม่าน A (กว้างและสูง), ราง B (ความกว้าง)"
  // รายการที่ขนาดยังไม่ครบ
  const noSizeItems = items.filter((item) => missingSize(item, item.product.price_unit));
  
  // ชื่อสินค้า + สิ่งที่ขาด เช่น ["ผ้าม่าน A (กว้างและสูง)", "ราง B (ความกว้าง)"]
  const noSizeNames = noSizeItems.map((item) => {
    const what = isAreaUnit(item.product.price_unit) ? "กว้างและสูง" : "ความกว้าง";
    return `${item.product.name} (${what})`;
  });
  
  if (noSizeNames.length > 0) {
    return { items, error: `กรุณากรอกขนาดให้ครบ: ${noSizeNames.join(", ")}` };
  }

  // ---------- ขั้น 4: รวมยอด ----------
  // ทุกห้องใช้รายการเดียวกัน → ยอดรวม = (รวมทุกรายการต่อ 1 ห้อง) × จำนวนห้อง
  const roomSum = items.reduce((sum, item) => sum + item.roomTotal, 0);
  const roomSubTotal = r2(roomSum);                    // ยอดต่อ 1 ห้อง
  const grandTotal = r2(roomSubTotal * roomCount);     // ยอดรวม (ราคาร้านรวม VAT แล้ว ไม่บวกเพิ่ม)
  const split = splitVat(grandTotal);                  // แยก VAT ออกมาโชว์
  const beforeVat = split.beforeVat;                   // มูลค่าสินค้าก่อน VAT
  const vatAmount = split.vat;                         // VAT 7% ที่อยู่ในยอดรวม
  const depositAmount = r2(grandTotal * DEPOSIT_RATE); // มัดจำ 50%
  return { items, error: null, roomSubTotal, grandTotal, beforeVat, vatAmount, depositAmount };
}

const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2 });

// หมายเหตุท้ายใบเสนอราคา: เงื่อนไขของร้าน + ถ้าติดเหมือนกันหลายชุด บอกยอดต่อชุด
//   (FlowAccount ไม่มีบรรทัดคูณจำนวนชุด รายการด้านบนจึงรวมทุกชุดแล้ว)
//   (1, 1500, 1500) → "1. ราคาข้างต้น...\n2. กำหนดยืนราคา 30 วัน...\n3. ส่งมอบงาน/ส่งของ 90 วัน"
//   (2, 1500, 3000) → ข้างบน + "\nติดเหมือนกัน 2 ชุด: ราคาต่อ 1 ชุด 1,500.00 บาท x 2 ชุด = 3,000.00 บาท"
function quotationRemarks(setCount: number, setSubTotal: number, grandTotal: number): string {
  const lines = [...SHOP_REMARKS];
  if (setCount > 1) {
    lines.push(`ติดเหมือนกัน ${setCount} ชุด: ราคาต่อ 1 ชุด ${money(setSubTotal)} บาท x ${setCount} ชุด = ${money(grandTotal)} บาท`);
  }
  return lines.join("\n");
}

// ช่องรายละเอียดของรายการในใบ FA: ชื่อห้อง + ขนาด + จำนวนชุด
//   ผ้าม่าน ห้องนอน 1 ชุด → "ห้องนอน: กว้าง 2 × สูง 1.5 ม. × 1 หน้าต่าง"
//   ราง ไม่ระบุห้อง 7 ชุด → "กว้าง 2 ม. × 1 หน้าต่าง (ติดเหมือนกัน 7 ชุด)"
//   อุปกรณ์ (ชุด/ชิ้น) ห้องนอน 1 ชุด → "ห้องนอน" · ไม่ระบุห้อง 7 ชุด → "ติดเหมือนกัน 7 ชุด" · ไม่ระบุห้อง 1 ชุด → ""
function faDescription(item: PricedItem, setCount: number): string {
  // ผ้าม่าน / ราง: quantity ใน FlowAccount = ตร.ม. / หลา / เมตร รวม → บอกขนาดที่มาของตัวเลขไว้
  let text = "";
  const size = sizeText(item.width, item.height, item.product.price_unit);
  if (size !== null) {
    text = `${size} × ${item.windows} หน้าต่าง`;
  }

  // ชื่อห้องที่ลูกค้าเลือกใน LIFF ไว้หน้าสุด
  const room = item.product.room_name;
  if (room && text === "") {
    text = room;
  } else if (room) {
    text = `${room}: ${text}`;
  }

  // ติดเหมือนกันหลายชุด: จำนวนในบรรทัดนี้รวมทุกชุดแล้ว → บอกไว้ ลูกค้าจะได้ไม่งงว่าทำไมจำนวนเยอะ
  if (setCount > 1 && text === "") {
    text = `ติดเหมือนกัน ${setCount} ชุด`;
  } else if (setCount > 1) {
    text = `${text} (ติดเหมือนกัน ${setCount} ชุด)`;
  }
  return text;
}

// body ใบเสนอราคาของ FlowAccount (สร้าง = SimpleDocument, แก้ไข = UpdateSimpleDocument + recordId)
export function faQuotationBody(p: {
  recordId?: number; customer: Record<string, unknown>; projectName: string | null; reference: string; // customer = details.customer (มี fa_contact_id เป็นตัวเลข / want_tax_invoice เป็น boolean)
  roomCount: number; items: PricedItem[]; roomSubTotal: number; vatAmount: number; grandTotal: number;
}) {
  return {
    recordId: p.recordId ?? 0,
    documentStructureType: p.recordId ? "UpdateSimpleDocument" : "SimpleDocument",
    ...contactFields(p.customer),
    publishedOn: today(),
    projectName: p.projectName ?? "",
    reference: p.reference,
    remarks: quotationRemarks(p.roomCount, p.roomSubTotal, p.grandTotal),
    // ราคาร้านรวม VAT แล้ว → FA แยก VAT ออกจากยอดเอง (แบบเดียวกับ amountFields ใน lib/documents.ts)
    isVatInclusive: true, //required
    isVat: true, //required
    subTotal: p.grandTotal, //required
    discountAmount: 0,
    totalAfterDiscount: p.grandTotal,
    vatAmount: p.vatAmount,
    grandTotal: p.grandTotal, //required
    items: p.items.map((i) => ({ //required
      type: (i.product.product_details?.type as number) ?? 3,
      name: i.product.name,
      description: faDescription(i, p.roomCount),
      // FlowAccount ไม่มีตัวคูณห้อง จึงรวมห้องเข้าไปในจำนวนของแต่ละรายการ
      quantity: r2(billedQuantity(i, i.product.price_unit) * p.roomCount),
      unitName: isAreaUnit(i.product.price_unit)
        ? i.product.price_unit
        : (i.product.product_details?.unit_name as string) ?? i.product.price_unit,
      pricePerUnit: i.unit_price,
      total: i.total,
    })),
  };
}

// ============================================================
// คิดราคาจากการ์ดในฟอร์มแอดมิน (ใช้ใน PUT /api/admin/quotations/{id})
// ============================================================
//   formItems = การ์ดที่หน้าเว็บส่งมา [{ product_id, width, height, quantity, room_name }]
//   ราคาต่อหน่วยดึงจากตาราง product เสมอ ไม่รับจากหน้าเว็บ
// ได้กลับไป
//   สินค้าบางตัวไม่มีใน DB / ขนาดไม่ครบ → { error: "ข้อความ" }
//   ครบ → ผลของ priceItems + itemRows (แถวที่พร้อมบันทึกลง quotation_item)
type FormItem = { product_id: number; width: number | null; height: number | null; quantity: number; room_name: string | null };

export async function priceFormItems(formItems: FormItem[], setCount: number) {
  // ขั้น 1: ดึงสินค้าทุกตัวในฟอร์ม ต้องเจอครบ
  const productIds = formItems.map((item) => item.product_id);
  const products = await prisma.product.findMany({ where: { product_id: { in: productIds } } });
  const productById = new Map(products.map((product) => [product.product_id, product]));

  // ขั้น 2: รวมขนาดจากฟอร์ม + ชื่อ/ราคา/หน่วยจาก DB เป็นแถวเดียว
  const rows: SourceRow[] = [];
  for (let index = 0; index < formItems.length; index++) {
    const item = formItems[index];
    const product = productById.get(item.product_id);
    if (product === undefined) {
      return { error: "ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่" };
    }
    rows.push({
      id: index, // ลำดับการ์ด ไว้หยิบ room_name คืนตอนสร้าง itemRows
      product_id: item.product_id,
      width: item.width,
      height: item.height,
      quantity: item.quantity,
      name: product.name,
      base_price: Number(product.base_price), // Decimal → number
      price_unit: product.price_unit,
      product_details: product.details as Record<string, unknown> | null,
      room_name: cleanRoomName(item.room_name),
    });
  }

  // ขั้น 3: คิดราคา (สูตรเดียวกับทุกที่)
  const priced = priceItems(rows, new Map(), setCount);
  if (priced.error !== null) {
    return { error: priced.error };
  }

  // ขั้น 4: แถวที่จะบันทึกลง quotation_item
  //   เช่น [{ product_id: 12, width: 2, height: 2.5, quantity: 1, unit_price: 500, room_name: "ห้องนอน" }]
  const itemRows = [];
  for (const item of priced.items) {
    itemRows.push({
      product_id: item.product_id,
      width: item.width,
      height: item.height,
      quantity: item.quantity,
      unit_price: item.unit_price,
      room_name: cleanRoomName(formItems[item.id].room_name),
    });
  }
  return { ...priced, error: null, itemRows: itemRows };
}

// ============================================================
// รางมาตรฐาน (ฝั่ง server) = สินค้า STANDARD_RAIL_PRODUCT_ID (lib/pricing.ts)
// ============================================================
//   คืนหน้าตาเดียวกับสินค้า 1 แถว (คิดราคาด้วย priceItems ได้เลย)
//   แอดมินเผลอลบ / ซ่อนแคตตาล็อกของรางนี้ → null (คนเรียกตอบ error)
//   เช่น { product_id: 94, name: "RL-02 รางม่านอลูมิเนียม...", base_price: 950, price_unit: "เมตร", product_details: {...} }
export async function findStandardRail() {
  const product = await prisma.product.findFirst({
    where: { product_id: STANDARD_RAIL_PRODUCT_ID, catalog: { is_visible: true } },
    select: { product_id: true, name: true, base_price: true, price_unit: true, details: true },
  });
  if (product === null) return null;

  return {
    product_id: product.product_id,
    name: product.name,
    base_price: Number(product.base_price), // Decimal → number
    price_unit: product.price_unit,
    product_details: product.details as Record<string, unknown> | null,
  };
}

// หมายเหตุท้ายใบแจ้งหนี้: งวดไหนของยอดเต็ม + เงื่อนไขร้าน 3 ข้อ (ใช้ SHOP_REMARKS ในไฟล์นี้)
export function installmentRemarks(label: string, total: number, serial: string | null) {
  const totalText = total.toLocaleString("th-TH", { minimumFractionDigits: 2 });
  return [
    `แบ่งชำระ${label} จากยอดรวม ${totalText} บาท ตามใบเสนอราคา ${serial}`,
    ...SHOP_REMARKS,
  ].join("\n");
}
