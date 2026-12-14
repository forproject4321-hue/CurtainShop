// ทดสอบการคิดราคาใบเสนอราคา + body ที่ส่ง FlowAccount (lib/quotation.ts, lib/documents.ts, lib/quotation-rules.ts)  รันด้วย: npm test
//   ราคาร้านรวม VAT แล้ว → ยอดรวม = ผลรวมสินค้า ไม่บวก VAT เพิ่ม แค่แยก VAT ออกมาโชว์ (× 7/107)
//   ตัวเลขที่คาดหวังคิดมือไว้ก่อน ตัวอย่างหลักใช้ใบเดียวกับที่ยิงเข้า FA จริง (รวม 9,980 บาท)
import { splitVat } from "@/lib/documents";
import { faQuotationBody, priceItems, type SourceRow } from "@/lib/quotation";
import { createQuotationSchema } from "@/lib/quotation-rules";

// ============================================================
// บล็อก 1: ตัวช่วย
// ============================================================
// แถวสินค้า 1 แถว (ค่าที่ไม่ใส่ = ไม่ระบุ)
function row(id: number, name: string, price: number, unit: string, width: number | null, height: number | null, quantity: number, room: string | null = null): SourceRow {
  return {
    id: id,
    product_id: id + 100,
    width: width,
    height: height,
    quantity: quantity,
    name: name,
    base_price: price,
    price_unit: unit,
    product_details: null,
    room_name: room,
  };
}

// ใบตัวอย่าง (เหมือนใบ QT202612140002 ใน FA):
//   รีโมท 890 × 2 ชิ้น = 1,780 · รางโชว์ 1,800 × 2 ชุด = 3,600 · ผ้ากันแสง 1 × 1 ม. 1,750/ตร.ม. = 1,750
//   ราง 950/ม. กว้าง 2 = 1,900 · ราง 950/ม. กว้าง 1 = 950 → รวม 9,980
const SAMPLE_ROWS = [
  row(1, "RM-01 รีโมทม่านไฟฟ้า 5 ช่อง", 890, "ชิ้น", null, null, 2),
  row(2, "RL-03 รางโชว์ไม้สักหัวกลม", 1800, "ชุด", null, null, 2),
  row(3, "BK-201 ผ้าม่านกันแสงลายลินินสีขาว", 1750, "ตร.ม.", 1, 1, 1),
  row(4, "RL-02 รางม่านอลูมิเนียม", 950, "เมตร", 2, null, 1),
  row(5, "RL-02 รางม่านอลูมิเนียม", 950, "เมตร", 1, null, 1),
];

// คิดราคาแล้วต้องผ่าน (ไม่มี error) ไว้ใช้ในเทสที่ต้องการยอด
function pricedOk(rows: SourceRow[], setCount: number) {
  const priced = priceItems(rows, new Map(), setCount);
  if (priced.error !== null) throw new Error(priced.error);
  return priced;
}

// body ที่จะส่ง FA ของใบตัวอย่าง
function faBody(rows: SourceRow[], setCount: number) {
  const priced = pricedOk(rows, setCount);
  return faQuotationBody({
    customer: { name: "ทิง นอง", phone: "0888888888", address: "กรุงเทพฯ" },
    projectName: null,
    reference: "Q30",
    roomCount: setCount,
    ...priced,
  });
}

// ============================================================
// บล็อก 2: แยก VAT ออกจากยอดรวม (splitVat)
// ============================================================
describe("splitVat: ราคารวม VAT แล้ว แยกเป็นก่อน VAT + VAT", () => {
  test("TC-Q01 10,700 → ก่อน VAT 10,000 + VAT 700", () => {
    expect(splitVat(10700)).toEqual({ beforeVat: 10000, vat: 700 });
  });

  test("TC-Q02 1,000 → ก่อน VAT 934.58 + VAT 65.42 (บวกกลับได้ 1,000 พอดี)", () => {
    const result = splitVat(1000);
    expect(result).toEqual({ beforeVat: 934.58, vat: 65.42 });
    expect(result.beforeVat + result.vat).toBeCloseTo(1000, 2);
  });

  test("TC-Q03 0 บาท → 0 + 0", () => {
    expect(splitVat(0)).toEqual({ beforeVat: 0, vat: 0 });
  });
});

// ============================================================
// บล็อก 3: คิดราคาทั้งใบ (priceItems)
// ============================================================
describe("priceItems: ยอดรวมไม่บวก VAT เพิ่ม", () => {
  test("TC-Q04 ใบตัวอย่าง 1 ชุด → รวม 9,980 = ก่อน VAT 9,327.10 + VAT 652.90 · มัดจำ 4,990", () => {
    const priced = pricedOk(SAMPLE_ROWS, 1);
    expect(priced.grandTotal).toBe(9980);
    expect(priced.beforeVat).toBe(9327.1);
    expect(priced.vatAmount).toBe(652.9);
    expect(priced.depositAmount).toBe(4990);
  });

  test("TC-Q05 ติดเหมือนกัน 3 ชุด → ยอดต่อชุด 9,980 × 3 = 29,940", () => {
    const priced = pricedOk(SAMPLE_ROWS, 3);
    expect(priced.roomSubTotal).toBe(9980);
    expect(priced.grandTotal).toBe(29940);
    expect(priced.depositAmount).toBe(14970);
  });

  test("TC-Q06 จำนวนเป็น 0 → error บอกชื่อสินค้า", () => {
    const priced = priceItems([row(1, "ผ้าม่าน A", 500, "ตร.ม.", 2, 1.5, 0)], new Map(), 1);
    expect(priced.error).toContain("ผ้าม่าน A");
  });

  test("TC-Q07 ผ้าม่านไม่กรอกสูง → error ขอขนาดให้ครบ", () => {
    const priced = priceItems([row(1, "ผ้าม่าน A", 500, "ตร.ม.", 2, null, 1)], new Map(), 1);
    expect(priced.error).toContain("กรุณากรอกขนาดให้ครบ");
  });
});

// ============================================================
// บล็อก 4: body ใบเสนอราคาที่ส่ง FlowAccount (faQuotationBody)
// ============================================================
describe("faQuotationBody: ส่ง FA แบบราคารวม VAT", () => {
  test("TC-Q08 ส่งแบบรวม VAT (isVatInclusive) ยอดตรงกับระบบ", () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.isVatInclusive).toBe(true);
    expect(body.subTotal).toBe(9980);
    expect(body.grandTotal).toBe(9980);
    expect(body.vatAmount).toBe(652.9);
    expect(body.reference).toBe("Q30");
  });

  test("TC-Q09 หมายเหตุ 3 ข้อตามใบของร้าน (รวม VAT / ยืนราคา 30 วัน / ส่งมอบ 90 วัน)", () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.remarks).toBe(
      "1. ราคาข้างต้นเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว\n" +
      "2. กำหนดยืนราคา 30 วัน นับจากวันที่เสนอราคา\n" +
      "3. ส่งมอบงาน/ส่งของ 90 วัน",
    );
  });

  test("TC-Q10 แบบเบสิก (ไม่ระบุห้อง 1 ชุด): ผ้ามีแค่ขนาด / ราง-อุปกรณ์ช่องรายละเอียดว่าง", () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.items[0].description).toBe("");                          // รีโมท
    expect(body.items[2].description).toBe("1 ม. x 1 ม. x 1 หน้าต่าง"); // ผ้า
    expect(body.items[3].description).toBe("");                          // ราง
  });

  test("TC-Q11 แบบแยกห้อง: ชื่อห้องขึ้นหน้าสุด", () => {
    const rows = [
      row(1, "ผ้าม่าน A", 1750, "ตร.ม.", 2, 1.5, 1, "ห้องนอน"),
      row(2, "ราง B", 950, "เมตร", 2, null, 1, "ห้องนอน"),
    ];
    const body = faBody(rows, 1);
    expect(body.items[0].description).toBe("ห้องนอน: 2 ม. x 1.5 ม. x 1 หน้าต่าง");
    expect(body.items[1].description).toBe("ห้องนอน");
  });

  test("TC-Q12 แบบติดหลายชุด: ทุกรายการบอก 'ติดเหมือนกัน n ชุด' และจำนวนคูณชุดแล้ว", () => {
    const rows = [
      row(1, "ผ้าม่าน A", 1750, "ตร.ม.", 1, 1, 1, "ห้องน้ำ"),
      row(2, "ราง B", 950, "เมตร", 2, null, 1),
    ];
    const body = faBody(rows, 7);
    expect(body.items[0].description).toBe("ห้องน้ำ: 1 ม. x 1 ม. x 1 หน้าต่าง (ติดเหมือนกัน 7 ชุด)");
    expect(body.items[1].description).toBe("ติดเหมือนกัน 7 ชุด");
    expect(body.items[0].quantity).toBe(7);  // 1 ตร.ม. × 7 ชุด
    expect(body.items[1].quantity).toBe(14); // 2 ม. × 7 ชุด
  });

  test("TC-Q13 แบบติดหลายชุด: หมายเหตุบอกยอดต่อ 1 ชุด และไม่มีคำว่า 'ห้อง' ปน", () => {
    const body = faBody([row(1, "ผ้าม่าน A", 1500, "ตร.ม.", 1, 1, 1)], 2);
    expect(body.remarks).toContain("ติดเหมือนกัน 2 ชุด: ราคาต่อ 1 ชุด 1,500.00 บาท x 2 ชุด = 3,000.00 บาท");
    expect(body.remarks).not.toContain("ห้อง");
  });
});

// ============================================================
// บล็อก 5: ตรวจรูปร่างข้อมูลที่หน้าเว็บส่งมา (createQuotationSchema)
// ============================================================
describe("createQuotationSchema", () => {
  const ITEM = { product_id: 14, width: 1, height: 1, quantity: 1, room_name: null };

  test("TC-Q14 ข้อมูลครบ → ผ่าน", () => {
    expect(createQuotationSchema.safeParse({ estimate_id: 46, items: [ITEM] }).success).toBe(true);
  });

  test("TC-Q15 ไม่มีรายการสินค้า → ไม่ผ่าน", () => {
    expect(createQuotationSchema.safeParse({ estimate_id: 46, items: [] }).success).toBe(false);
  });

  test("TC-Q16 ชื่อห้องยาวเกิน 100 ตัว → ไม่ผ่าน", () => {
    const longRoom = { ...ITEM, room_name: "ก".repeat(101) };
    expect(createQuotationSchema.safeParse({ estimate_id: 46, items: [longRoom] }).success).toBe(false);
  });

  test("TC-Q17 ส่งราคามาเอง → ถูกตัดทิ้ง (server ไม่รับราคาจากหน้าเว็บ)", () => {
    const result = createQuotationSchema.safeParse({ estimate_id: 46, items: [{ ...ITEM, unit_price: 1 }] });
    expect(result.success).toBe(true);
    expect(result.data?.items[0]).not.toHaveProperty("unit_price");
  });
});
