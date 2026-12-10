// คำนวณใบเสนอราคา + สร้าง body ของ FlowAccount ใช้ร่วมกันตอนสร้าง (POST) และแก้ไข (PUT) ใบเสนอราคา
//   แอดมินแก้ได้แค่ กว้าง / สูง / จำนวนหน้าต่างต่อห้อง (Use Case 12)
//   สินค้า ราคาต่อหน่วย (base_price) จำนวนห้อง และมัดจำ 50% ระบบกำหนดเอง
import "server-only";
import { contactFields, r2, today, VAT_RATE } from "./documents";
import { billedQuantity, isAreaUnit, lineTotal, missingSize, usesSize } from "./pricing";
import { MAX_QTY } from "./quantity";

const DEPOSIT_RATE = 0.5; // มัดจำ 50% ของยอดรวม

// แถวสินค้าจากฐานข้อมูล (price_estimate_item หรือ quotation_item join product)
export type SourceRow = {
  id: number; product_id: number; width: string | number | null; height: string | number | null; quantity: number;
  name: string; base_price: string | number; price_unit: string; product_details: Record<string, unknown> | null;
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
//   ครบ          → { items, error: null, ยอดต่อห้อง, ยอดก่อน VAT, VAT, ยอดรวม, มัดจำ }
// ตัวอย่าง ผ้า ตร.ม. กว้าง 2 สูง 1.5 1 หน้าต่าง ฿500 จำนวน 2 ห้อง
//   ยอดต่อห้อง 1,500 → ก่อน VAT 3,000 → VAT 210 → รวม 3,210 → มัดจำ 1,605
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
  const subTotal = r2(roomSubTotal * roomCount);       // ยอดก่อน VAT
  const vatAmount = r2(subTotal * VAT_RATE);           // VAT 7%
  const grandTotal = r2(subTotal + vatAmount);         // ยอดรวม VAT
  const depositAmount = r2(grandTotal * DEPOSIT_RATE); // มัดจำ 50%
  return { items, error: null, roomSubTotal, subTotal, vatAmount, grandTotal, depositAmount };
}

const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2 });

// body ใบเสนอราคาของ FlowAccount (สร้าง = SimpleDocument, แก้ไข = UpdateSimpleDocument + recordId)
export function faQuotationBody(p: {
  recordId?: number; customer: Record<string, string | null>; projectName: string | null; reference: string;
  roomCount: number; items: PricedItem[]; roomSubTotal: number; subTotal: number; vatAmount: number; grandTotal: number;
}) {
  return {
    recordId: p.recordId ?? 0,
    documentStructureType: p.recordId ? "UpdateSimpleDocument" : "SimpleDocument",
    ...contactFields(p.customer),
    publishedOn: today(),
    projectName: p.projectName ?? "",
    reference: p.reference,
    // FlowAccount ไม่มีบรรทัดคูณจำนวนห้อง รายการด้านบนจึงรวมทุกห้องแล้ว แจ้งยอดต่อห้องไว้ในหมายเหตุ
    remarks: p.roomCount > 1
      ? `ราคาต่อ 1 ห้อง ${money(p.roomSubTotal)} บาท x ${p.roomCount} ห้อง = ${money(p.subTotal)} บาท (ก่อน VAT)`
      : "",
    isVatInclusive: false, //required
    isVat: true, //required
    subTotal: p.subTotal, //required
    discountAmount: 0,
    totalAfterDiscount: p.subTotal,
    vatAmount: p.vatAmount,
    grandTotal: p.grandTotal, //required
    items: p.items.map((i) => ({ //required
      type: (i.product.product_details?.type as number) ?? 3,
      name: i.product.name,
      // ผ้าม่าน: quantity ใน FlowAccount = ตร.ม. รวม ให้ quantity x pricePerUnit = total
      description: isAreaUnit(i.product.price_unit)
        ? `${i.width} x ${i.height} ม. x ${i.windows} หน้าต่าง` + (p.roomCount > 1 ? ` x ${p.roomCount} ห้อง` : "")
        : "",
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
