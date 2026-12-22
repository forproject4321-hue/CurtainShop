// ตัวช่วยที่ใช้ร่วมกันตอนสร้างเอกสาร FlowAccount (ใบแจ้งหนี้ / ใบกำกับภาษี / ใบเสร็จ)
import { branchText } from "./buyer-rules";
import { SHOP_REMARKS } from "./quotation";

export const VAT_RATE = 0.07;

// เลขประเภทเอกสารของ FlowAccount ใช้ใน documentReference ตอน upgrade
export const FA_DOC_TYPE = { quotation: 3, billingNote: 5, taxInvoice: 7 } as const;

export const r2 = (n: number) => Math.round(n * 100) / 100;

// ราคาสินค้าของร้านรวม VAT แล้ว (ใบเสนอราคาของร้าน: "ราคาข้างต้นเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว")
//   ยอดรวมจึงไม่บวก VAT เพิ่ม แค่แยก VAT ออกมาโชว์: VAT = ยอด × 7/107 · ก่อน VAT = ยอด − VAT
//   10,700 → { beforeVat: 10000, vat: 700 } · 1,000 → { beforeVat: 934.58, vat: 65.42 }
export function splitVat(total: number) {
  const vat = r2((total * VAT_RATE) / (1 + VAT_RATE));
  return { beforeVat: r2(total - vat), vat };
}

// yyyy-MM-dd ตามเวลาไทย
export const today = (addDays = 0) =>
  new Date(Date.now() + addDays * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });

// ข้อมูลลูกค้าที่คัดลอกลงใบเสนอราคา (quotation.details.customer)
//   ใช้ที่ลูกค้ากรอกในใบประเมินราคา (price_estimate.details.billing: บุคคลธรรมดา / นิติบุคคล)
//   ใบประเมินเก่าที่ยังไม่มี billing = ข้อมูลของฉัน (ตาราง customer) เป็นบุคคลธรรมดา
export function buyerSnapshot(customer: any, estimateDetails: any) {
  const billing = estimateDetails?.billing;
  if (billing?.name) return { ...billing };
  const d = customer.details ?? {};
  return {
    contact_group: "person", name: customer.full_name, phone: customer.phone, address: customer.address,
    email: customer.email, zip_code: d.zip_code, tax_id: d.tax_id, branch: d.branch, branch_name: d.branch_name,
    want_tax_invoice: Boolean(d.tax_id), // ใบประเมินเก่า: เคยกรอกเลขผู้เสียภาษี = ขอใบกำกับภาษี
  };
}

// ข้อมูลลูกค้าบนเอกสาร จากสำเนาที่เก็บไว้ใน quotation.details.customer
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contactFields(c: any) {
  return {
    contactName: c.name, // required
    contactPerson: c.contact_person ?? "",
    contactAddress: c.address ?? "",
    contactNumber: c.phone ?? "",
    contactEmail: c.email ?? "",
    contactZipCode: c.zip_code ?? "",
    contactTaxId: c.tax_id ?? "",
    // เอกสารมีช่องสาขาช่องเดียว FlowAccount พิมพ์ในวงเล็บตามตัวอักษร → รวมชื่อ + รหัสเอง เช่น "บางนา 00001"
    contactBranch: branchText(c),
    // 1 = บุคคลธรรมดา, 3 = นิติบุคคล; สำเนาเก่าที่ไม่มี contact_group เดาจากเลขผู้เสียภาษี
    contactGroup: c.contact_group ? (c.contact_group === "company" ? 3 : 1) : c.tax_id ? 3 : 1,
    // id รายชื่อใน FA (faContactId ใน lib/flowaccount.ts) ไม่มี = undefined → JSON ตัดช่องนี้ทิ้ง ส่งแบบไม่ระบุ id
    contactId: c.fa_contact_id ? Number(c.fa_contact_id) : undefined,
  };
}
export function itemListText( items: {
    width: unknown;          // Decimal | null (null = ชิ้น/ชุด ไม่มีขนาด)
    height: unknown;         // Decimal | null
    quantity: number;        // จำนวนต่อ 1 ชุด
    room_name: string | null;
    product: { name: string };
  }[],
  setCount: number){
    let set = "";
    if (setCount > 1) {
      set = `ติดเหมือนกัน ${setCount} ชุด`;
    }
    // รายการสินค้า เช่น ["1. BK-101 ผ้าม่าน (ห้องนอน) กว้าง 3 × สูง 2.8 ม. × 1", ...]
    const lines: string[] = [];
    let number = 1;
    for (const item of items) {
    let text = `${number}. ${item.product.name}`;

    // ห้อง: มีค่อยใส่
    if (item.room_name) {
        text = text + ` (${item.room_name})`;
    }

    // ขนาด: ชิ้น/ชุด ไม่มีขนาด (width = null)
    if (item.width !== null) {
        text = text + ` กว้าง ${Number(item.width)}`;
        if (item.height !== null) {
        text = text + ` × สูง ${Number(item.height)}`;
        }
        text = text + " ม.";
    }

    text = text + ` × ${item.quantity}`;
    lines.push(text);
    number = number + 1;
    }
    return `รายการตามใบเสนอราคา ${set}\n` + lines.join("\n");
}
export function installmentRemarks(label: string, total: number, serial: string | null) {
  const totalText = total.toLocaleString("th-TH", { minimumFractionDigits: 2 });
  return [
    `แบ่งชำระ${label} จากยอดรวม ${totalText} บาท ตามใบเสนอราคา ${serial}`,
    ...SHOP_REMARKS,
  ].join("\n");
}
// ยอดของใบแจ้งหนี้/ใบกำกับภาษี/ใบเสร็จ เป็นยอดรวม VAT แล้ว (มาจาก quotation.total_amount)
// จึงส่งแบบ isVatInclusive แล้วแยก VAT ออกมา (× 7/107) เป็นรายการเดียว
export function amountFields(amount: number, itemName: string,description: string) {
  return {
    isVatInclusive: true, // required
    isVat: true, // required
    subTotal: amount, // required
    discountAmount: 0,
    totalAfterDiscount: amount, // required
    vatAmount: splitVat(amount).vat,
    grandTotal: amount, // required
    items: [{ type: 3, name: itemName, description: description,quantity: 1, unitName: "งาน", pricePerUnit: amount, total: amount }], // required
  };
}

// FlowAccount ตอบสำเร็จหรือไม่ คืนเอกสารที่ได้ (มี recordId, documentSerial)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function faDoc(fa: { status: number; data: any }) {
  const doc = fa.data?.data;
  return fa.status === 200 && fa.data?.status && doc?.recordId ? doc : null;
}
