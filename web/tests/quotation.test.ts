// ทดสอบการคิดราคาใบเสนอราคา + body ที่ส่ง FlowAccount (lib/quotation.ts, lib/documents.ts, lib/quotation-rules.ts)  รันด้วย: npm test
//   ราคาร้านรวม VAT แล้ว → ยอดรวม = ผลรวมสินค้า ไม่บวก VAT เพิ่ม แค่แยก VAT ออกมาโชว์ (× 7/107)
//   ตัวเลขที่คาดหวังคิดมือไว้ก่อน ตัวอย่างหลักใช้ใบเดียวกับที่ยิงเข้า FA จริง (รวม 9,980 บาท)
import { splitVat } from "@/lib/documents";
import { faQuotationBody, priceItems, type SourceRow } from "@/lib/quotation";
import { createQuotationSchema } from "@/lib/quotation-rules";
import { testCase } from "./test-case";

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

// เทสในไฟล์นี้ = UC 12 ทำใบเสนอราคา (ส่วนคิดราคา + ส่ง FA) · ต่อเลขจาก admin-quotations.test.ts (01–21)
const UC12 = { code: "UC12", ref: "UC 12", verified: true };

// ============================================================
// บล็อก 2: แยก VAT ออกจากยอดรวม (splitVat)
// ============================================================
describe("splitVat: ราคารวม VAT แล้ว แยกเป็นก่อน VAT + VAT", () => {
  testCase(UC12, {
    no: "22",
    category: "Pricing (VAT)",
    scenario: "แยก VAT จากยอดรวม VAT ลงตัว",
    prerequisites: "ราคาร้านรวม VAT 7% แล้ว",
    data: "฿10,700",
    steps: ["splitVat(10700)"],
    expected: "ก่อน VAT ฿10,000 + VAT ฿700",
  }, () => {
    expect(splitVat(10700)).toEqual({ beforeVat: 10000, vat: 700 });
  });

  testCase(UC12, {
    no: "23",
    category: "Pricing (VAT)",
    scenario: "แยก VAT แล้วปัดเศษ บวกกลับได้ยอดเดิมพอดี",
    prerequisites: "ราคาร้านรวม VAT 7% แล้ว",
    data: "฿1,000",
    steps: ["splitVat(1000)", "บวก ก่อน VAT + VAT"],
    expected: "ก่อน VAT ฿934.58 + VAT ฿65.42 = ฿1,000",
  }, () => {
    const result = splitVat(1000);
    expect(result).toEqual({ beforeVat: 934.58, vat: 65.42 });
    expect(result.beforeVat + result.vat).toBeCloseTo(1000, 2);
  });

  testCase(UC12, {
    no: "24",
    category: "Pricing (VAT)",
    scenario: "ยอด 0 บาท",
    prerequisites: "-",
    data: "฿0",
    steps: ["splitVat(0)"],
    expected: "฿0 + ฿0",
  }, () => {
    expect(splitVat(0)).toEqual({ beforeVat: 0, vat: 0 });
  });
});

// ============================================================
// บล็อก 3: คิดราคาทั้งใบ (priceItems)
// ============================================================
describe("priceItems: ยอดรวมไม่บวก VAT เพิ่ม", () => {
  testCase(UC12, {
    no: "25",
    category: "Pricing",
    scenario: "คิดราคาทั้งใบ 1 ชุด (ยอดรวมไม่บวก VAT เพิ่ม)",
    prerequisites: "ใบตัวอย่างเหมือนใบ QT202612140002 ใน FA (5 รายการ)",
    data: "รีโมท 890 × 2 · รางโชว์ 1,800 × 2 · ผ้า 1 × 1 ม. 1,750 · ราง 950 × 2 ม. · ราง 950 × 1 ม. · 1 ชุด",
    steps: ["priceItems(rows, 1 ชุด)", "ตรวจยอดรวม / ก่อน VAT / VAT / มัดจำ"],
    expected: "รวม ฿9,980 = ก่อน VAT ฿9,327.10 + VAT ฿652.90 · มัดจำ ฿4,990",
  }, () => {
    const priced = pricedOk(SAMPLE_ROWS, 1);
    expect(priced.grandTotal).toBe(9980);
    expect(priced.beforeVat).toBe(9327.1);
    expect(priced.vatAmount).toBe(652.9);
    expect(priced.depositAmount).toBe(4990);
  });

  testCase(UC12, {
    no: "26",
    category: "Pricing",
    scenario: "ติดเหมือนกันหลายชุด → ยอดต่อชุด × จำนวนชุด",
    prerequisites: "ใบตัวอย่างเดียวกับ TC-UC12-25",
    data: "3 ชุด",
    steps: ["priceItems(rows, 3 ชุด)", "ตรวจยอดต่อชุด / ยอดรวม / มัดจำ"],
    expected: "ต่อชุด ฿9,980 × 3 = ฿29,940 · มัดจำ ฿14,970",
  }, () => {
    const priced = pricedOk(SAMPLE_ROWS, 3);
    expect(priced.roomSubTotal).toBe(9980);
    expect(priced.grandTotal).toBe(29940);
    expect(priced.depositAmount).toBe(14970);
  });

  testCase(UC12, {
    no: "27",
    category: "Validation",
    scenario: "จำนวนเป็น 0 → error บอกชื่อสินค้า",
    prerequisites: "-",
    data: "\"ผ้าม่าน A\" จำนวน 0",
    steps: ["priceItems()", "ตรวจข้อความ error"],
    expected: "error มีชื่อ \"ผ้าม่าน A\"",
  }, () => {
    const priced = priceItems([row(1, "ผ้าม่าน A", 500, "ตร.ม.", 2, 1.5, 0)], new Map(), 1);
    expect(priced.error).toContain("ผ้าม่าน A");
  });

  testCase(UC12, {
    no: "28",
    category: "Validation",
    scenario: "ผ้าม่านไม่กรอกสูง → error ขอขนาดให้ครบ",
    prerequisites: "-",
    data: "\"ผ้าม่าน A\" ตร.ม. กว้าง 2, สูง null",
    steps: ["priceItems()", "ตรวจข้อความ error"],
    expected: "error มี \"กรุณากรอกขนาดให้ครบ\"",
  }, () => {
    const priced = priceItems([row(1, "ผ้าม่าน A", 500, "ตร.ม.", 2, null, 1)], new Map(), 1);
    expect(priced.error).toContain("กรุณากรอกขนาดให้ครบ");
  });
});

// ============================================================
// บล็อก 4: body ใบเสนอราคาที่ส่ง FlowAccount (faQuotationBody)
// ============================================================
describe("faQuotationBody: ส่ง FA แบบราคารวม VAT", () => {
  testCase(UC12, {
    no: "29",
    category: "Integration (FlowAccount)",
    scenario: "ส่ง FA แบบราคารวม VAT ยอดตรงกับระบบ",
    prerequisites: "ใบตัวอย่างเดียวกับ TC-UC12-25",
    data: "1 ชุด, reference \"Q30\"",
    steps: ["faQuotationBody()", "ตรวจยอดและ reference"],
    expected: "isVatInclusive true · subTotal = grandTotal = ฿9,980 · VAT ฿652.90 · reference \"Q30\"",
  }, () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.isVatInclusive).toBe(true);
    expect(body.subTotal).toBe(9980);
    expect(body.grandTotal).toBe(9980);
    expect(body.vatAmount).toBe(652.9);
    expect(body.reference).toBe("Q30");
  });

  testCase(UC12, {
    no: "30",
    category: "Integration (FlowAccount)",
    scenario: "หมายเหตุ 3 ข้อตามใบของร้าน",
    prerequisites: "ใบตัวอย่างเดียวกับ TC-UC12-25",
    data: "1 ชุด",
    steps: ["faQuotationBody()", "ตรวจ remarks"],
    expected: "1. รวม VAT 7% แล้ว · 2. ยืนราคา 30 วัน · 3. ส่งมอบ 90 วัน",
  }, () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.remarks).toBe(
      "1. ราคาข้างต้นเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว\n" +
      "2. กำหนดยืนราคา 30 วัน นับจากวันที่เสนอราคา\n" +
      "3. ส่งมอบงาน/ส่งของ 90 วัน",
    );
  });

  testCase(UC12, {
    no: "31",
    category: "Integration (FlowAccount)",
    scenario: "แบบเบสิก (ไม่ระบุห้อง 1 ชุด): ผ้ากับรางบอกขนาด / อุปกรณ์ไม่มีรายละเอียด",
    prerequisites: "ใบตัวอย่างเดียวกับ TC-UC12-25",
    data: "1 ชุด ไม่ระบุห้อง",
    steps: ["faQuotationBody()", "ตรวจ description ของรีโมท / ผ้า / ราง"],
    expected: "รีโมท \"\" · ผ้า \"กว้าง 1 × สูง 1 ม. × 1 หน้าต่าง\" · ราง \"กว้าง 2 ม. × 1 หน้าต่าง\"",
  }, () => {
    const body = faBody(SAMPLE_ROWS, 1);
    expect(body.items[0].description).toBe("");                          // รีโมท
    expect(body.items[2].description).toBe("กว้าง 1 × สูง 1 ม. × 1 หน้าต่าง"); // ผ้า
    expect(body.items[3].description).toBe("กว้าง 2 ม. × 1 หน้าต่าง");                          // ราง
  });

  testCase(UC12, {
    no: "32",
    category: "Integration (FlowAccount)",
    scenario: "แบบแยกห้อง: ชื่อห้องขึ้นหน้าสุด",
    prerequisites: "-",
    data: "ผ้า A 2 × 1.5 ม. ห้องนอน + ราง B 2 ม. ห้องนอน",
    steps: ["faQuotationBody()", "ตรวจ description"],
    expected: "ผ้า \"ห้องนอน: กว้าง 2 × สูง 1.5 ม. × 1 หน้าต่าง\" · ราง \"ห้องนอน: กว้าง 2 ม. × 1 หน้าต่าง\"",
  }, () => {
    const rows = [
      row(1, "ผ้าม่าน A", 1750, "ตร.ม.", 2, 1.5, 1, "ห้องนอน"),
      row(2, "ราง B", 950, "เมตร", 2, null, 1, "ห้องนอน"),
    ];
    const body = faBody(rows, 1);
    expect(body.items[0].description).toBe("ห้องนอน: กว้าง 2 × สูง 1.5 ม. × 1 หน้าต่าง");
    expect(body.items[1].description).toBe("ห้องนอน: กว้าง 2 ม. × 1 หน้าต่าง");
  });

  testCase(UC12, {
    no: "33",
    category: "Integration (FlowAccount)",
    scenario: "แบบติดหลายชุด: ทุกรายการบอกจำนวนชุด และจำนวนคูณชุดแล้ว",
    prerequisites: "-",
    data: "ผ้า A 1 × 1 ม. ห้องน้ำ + ราง B 2 ม. · 7 ชุด",
    steps: ["faQuotationBody()", "ตรวจ description และ quantity"],
    expected: "description ลงท้าย \"(ติดเหมือนกัน 7 ชุด)\" · ผ้า 7 ตร.ม. · ราง 14 ม.",
  }, () => {
    const rows = [
      row(1, "ผ้าม่าน A", 1750, "ตร.ม.", 1, 1, 1, "ห้องน้ำ"),
      row(2, "ราง B", 950, "เมตร", 2, null, 1),
    ];
    const body = faBody(rows, 7);
    expect(body.items[0].description).toBe("ห้องน้ำ: กว้าง 1 × สูง 1 ม. × 1 หน้าต่าง (ติดเหมือนกัน 7 ชุด)");
    expect(body.items[1].description).toBe("กว้าง 2 ม. × 1 หน้าต่าง (ติดเหมือนกัน 7 ชุด)");
    expect(body.items[0].quantity).toBe(7);  // 1 ตร.ม. × 7 ชุด
    expect(body.items[1].quantity).toBe(14); // 2 ม. × 7 ชุด
  });

  testCase(UC12, {
    no: "34",
    category: "Integration (FlowAccount)",
    scenario: "แบบติดหลายชุด: หมายเหตุบอกยอดต่อ 1 ชุด และไม่มีคำว่า 'ห้อง' ปน",
    prerequisites: "-",
    data: "ผ้า A 1 × 1 ม. ฿1,500 · 2 ชุด",
    steps: ["faQuotationBody()", "ตรวจ remarks"],
    expected: "มี \"ติดเหมือนกัน 2 ชุด: ราคาต่อ 1 ชุด 1,500.00 บาท x 2 ชุด = 3,000.00 บาท\" และไม่มีคำว่า \"ห้อง\"",
  }, () => {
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

  testCase(UC12, {
    no: "35",
    category: "Validation",
    scenario: "ข้อมูลครบ → ผ่าน",
    prerequisites: "-",
    data: "estimate_id 46, สินค้า 14 ขนาด 1 × 1 ม.",
    steps: ["createQuotationSchema.safeParse()"],
    expected: "success = true",
  }, () => {
    expect(createQuotationSchema.safeParse({ estimate_id: 46, set_count: 1, items: [ITEM] }).success).toBe(true);
  });

  testCase(UC12, {
    no: "36",
    category: "Validation",
    scenario: "ไม่มีรายการสินค้า → ไม่ผ่าน",
    prerequisites: "-",
    data: "estimate_id 46, items: []",
    steps: ["createQuotationSchema.safeParse()"],
    expected: "success = false",
  }, () => {
    expect(createQuotationSchema.safeParse({ estimate_id: 46, set_count: 1, items: [] }).success).toBe(false);
  });

  testCase(UC12, {
    no: "37",
    category: "Validation",
    scenario: "ชื่อห้องยาวเกิน 100 ตัวอักษร → ไม่ผ่าน",
    prerequisites: "-",
    data: "room_name = \"ก\" × 101",
    steps: ["createQuotationSchema.safeParse()"],
    expected: "success = false",
  }, () => {
    const longRoom = { ...ITEM, room_name: "ก".repeat(101) };
    expect(createQuotationSchema.safeParse({ estimate_id: 46, set_count: 1, items: [longRoom] }).success).toBe(false);
  });

  testCase(UC12, {
    no: "38",
    category: "Security",
    scenario: "หน้าเว็บส่งราคามาเอง → ถูกตัดทิ้ง",
    prerequisites: "-",
    data: "สินค้า 14 แนบ unit_price: 1",
    steps: ["createQuotationSchema.safeParse()", "ตรวจรายการที่ได้"],
    expected: "ผ่าน แต่ไม่มี unit_price (server ไม่รับราคาจากหน้าเว็บ)",
  }, () => {
    const result = createQuotationSchema.safeParse({ estimate_id: 46, set_count: 1, items: [{ ...ITEM, unit_price: 1 }] });
    expect(result.success).toBe(true);
    expect(result.data?.items[0]).not.toHaveProperty("unit_price");
  });
});
