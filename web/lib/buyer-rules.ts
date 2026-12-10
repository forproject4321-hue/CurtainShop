// กฎตรวจข้อมูลผู้ซื้อ (Zod schema) ใช้ที่เดียวทั้งหน้าเว็บและ server
//   หน้าเว็บ: components/liff/BuyerInfo.tsx (ลูกค้าเห็น error ตั้งแต่กด "เสร็จ")
//   server:   lib/buyer.ts parseProfile / parseEstimateBuyer (กันคนยิง API ตรง)
//   ไฟล์นี้ไม่มี "server-only" และไม่ต่อฐานข้อมูล เพราะหน้าเว็บต้อง import ได้
//
// วิธีใช้: schema.safeParse(ข้อมูล)
//   ผ่าน   → { success: true,  data: ข้อมูลที่ทำความสะอาดแล้ว }
//   ไม่ผ่าน → { success: false, error } ใช้ firstError(result) เอาข้อความแรกไปแสดง
//   ช่องที่ไม่ได้ประกาศไว้ใน schema ถูกทิ้งเอง (ไม่เชื่อข้อมูลจากหน้าเว็บ)
import { z } from "zod";

// ============================================================
// บล็อก 1: ค่าคงที่
// ============================================================
export const EMAIL_MAX_LENGTH = 100; // = ขนาดคอลัมน์ customer.email varchar(100) เกินแล้วฐานข้อมูลไม่รับ
export const NAME_MAX_LENGTH = 100;  // = ขนาดคอลัมน์ customer.full_name varchar(100)
export const HEAD_OFFICE = "สำนักงานใหญ่"; // นิติบุคคลที่ไม่กรอกสาขา = สำนักงานใหญ่

// เบอร์มือถือ: ขึ้นต้น 0 ตามด้วยตัวเลข 8-9 ตัว (รวม 9-10 หลัก)
//   ^0      = ตัวแรกต้องเป็น 0
//   \d{8,9} = ตัวเลขอีก 8 หรือ 9 ตัว
//   $       = จบแค่นั้น ห้ามมีอะไรต่อ
//   รับ "0812345678", "021234567" · ไม่รับ "812345678" (ไม่มี 0), "08123" (สั้นไป)
const PHONE_PATTERN = /^0\d{8,9}$/;

// รหัสไปรษณีย์: ตัวเลข 5 ตัวพอดี · รับ "10110" · ไม่รับ "1011", "10110a"
const ZIP_CODE_PATTERN = /^\d{5}$/;

// อีเมล: มี @ คั่น และหลัง @ มีจุด (เช็กคร่าวๆ พอ ไม่ต้องตรงมาตรฐานทุกข้อ)
//   [^\s@]+ = ตัวอักษรที่ไม่ใช่ช่องว่างและไม่ใช่ @ อย่างน้อย 1 ตัว
//   รับ "a@b.com" · ไม่รับ "a@b", "a b@c.com", "@b.com"
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// รหัสสาขา (ตามที่กรมสรรพากรออกให้): ตัวเลข 5 ตัวพอดี · รับ "00001" · ไม่รับ "1", "0001a", "บางนา"
const BRANCH_CODE_PATTERN = /^\d{5}$/;

// เลขผู้เสียภาษี / เลขบัตรประชาชน: ตัวเลข 13 ตัวพอดี · รับ "1234567890123" · ไม่รับ "123", "1-2345-67890-12-3"
const TAX_ID_PATTERN = /^\d{13}$/;

// ============================================================
// บล็อก 2: ทำความสะอาดค่าที่ส่งมา (ก่อนตรวจ)
// ============================================================
// ข้อความ: ตัดช่องว่างหน้า-หลัง · ไม่ได้ส่งมา หรือไม่ใช่ข้อความ (null, ตัวเลข) = ""
//   "  สมชาย " → "สมชาย" · undefined → "" · 123 → ""
function cleanText(value: unknown) {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

// เบอร์โทร: ลบขีดและช่องว่างออก ลูกค้าพิมพ์แบบไหนก็ได้ ("081-234 5678" → "0812345678")
function cleanPhone(value: unknown) {
  return cleanText(value).replace(/[-\s]/g, "");
}

// ============================================================
// บล็อก 3: ช่องที่ใช้ทั้งสองฟอร์ม
// ============================================================
// z.preprocess(ทำความสะอาด, กฎ) = ทำความสะอาดก่อน แล้วค่อยตรวจ
const textField = z.preprocess(cleanText, z.string());

const phoneField = z.preprocess(cleanPhone, z.string()
  .min(1, "กรุณากรอกเบอร์มือถือ")
  .regex(PHONE_PATTERN, "เบอร์มือถือต้องเป็นตัวเลข 9-10 หลัก ขึ้นต้นด้วย 0"));

const addressField = z.preprocess(cleanText, z.string()
  .min(1, "กรุณากรอกที่อยู่"));

// ไม่บังคับ: ว่าง = ผ่าน · กรอกมา = ต้องเป็นเลข 5 หลัก
const zipCodeField = z.preprocess(cleanText, z.string()
  .refine((zipCode) => zipCode === "" || ZIP_CODE_PATTERN.test(zipCode), "รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก"));

// ไม่บังคับ: ว่าง = ผ่าน · กรอกมา = ไม่เกิน 100 ตัว และรูปแบบถูก
const emailField = z.preprocess(cleanText, z.string()
  .max(EMAIL_MAX_LENGTH, `อีเมลยาวเกิน ${EMAIL_MAX_LENGTH} ตัวอักษร`)
  .refine((email) => email === "" || EMAIL_PATTERN.test(email), "รูปแบบอีเมลไม่ถูกต้อง"));

const nameMaxMessage = `ชื่อยาวเกิน ${NAME_MAX_LENGTH} ตัวอักษร`;

// ============================================================
// บล็อก 4: ข้อมูลของฉัน (ตาราง customer)
// ============================================================
export const profileSchema = z.object({
  name: z.preprocess(cleanText, z.string()
    .min(1, "กรุณากรอกชื่อ-นามสกุล")
    .max(NAME_MAX_LENGTH, nameMaxMessage)),
  phone: phoneField,
  address: addressField,
  zip_code: zipCodeField,
  email: emailField,
});

// ข้อมูลที่ผ่านการตรวจแล้ว เช่น { name: "สมชาย", phone: "0812345678", address: "...", zip_code: "", email: "" }
export type ProfileValues = z.infer<typeof profileSchema>;

// ============================================================
// บล็อก 5: ข้อมูลผู้ซื้อบนใบประเมินราคา (price_estimate.details.billing)
// ============================================================
// บุคคลธรรมดา / นิติบุคคล คีย์ตรงกับช่อง contact* ของ FlowAccount (lib/documents.ts contactFields)
export const estimateBuyerSchema = z.object({
  // ส่งค่าอื่นมา (หรือไม่ส่ง) = บุคคลธรรมดา
  contact_group: z.preprocess((value) => (value === "company" ? "company" : "person"), z.enum(["person", "company"])),
  name: z.preprocess(cleanText, z.string().max(NAME_MAX_LENGTH, nameMaxMessage)),
  contact_person: textField,
  branch: textField,      // "สำนักงานใหญ่" หรือ รหัสสาขา 5 หลัก เช่น "00001" (นิติบุคคล)
  branch_name: textField, // ชื่อสาขา เช่น "บางนา" (เฉพาะเลือก "สาขา")
  tax_id: textField,
  // ต้องเป็น true จริงๆ ถึงนับว่าขอใบกำกับภาษี ("true" ข้อความ = ไม่ขอ)
  want_tax_invoice: z.preprocess((value) => value === true, z.boolean()),
  phone: phoneField,
  address: addressField,
  zip_code: zipCodeField,
  email: emailField,
})
  // กฎที่ขึ้นกับช่องอื่น (ประเภทผู้ซื้อ / ขอใบกำกับภาษีไหม)
  //   when: () => true = ตรวจทุกครั้ง แม้ช่องอื่นยังผิดอยู่ (ปกติ Zod ข้ามข้อนี้ถ้ามีช่องไหนผิดก่อน)
  //   → หน้าเว็บขึ้นแดงใต้ช่องชื่อได้พร้อมกับช่องเบอร์ ไม่ต้องแก้ทีละรอบ
  //   ปลอดภัย เพราะทุกช่องผ่าน preprocess มาเป็นข้อความแล้ว (ไม่มี undefined)
  .superRefine((buyer, ctx) => {
    const company = buyer.contact_group === "company";
    if (!buyer.name) {
      ctx.addIssue({ code: "custom", path: ["name"], message: company ? "กรุณากรอกชื่อธุรกิจ" : "กรุณากรอกชื่อ-นามสกุล" });
    }
    if (company && !buyer.contact_person) {
      ctx.addIssue({ code: "custom", path: ["contact_person"], message: "กรุณากรอกชื่อผู้ติดต่อ" });
    }
    // เลือก "สาขา" (กรอกรหัสมา ไม่ใช่สำนักงานใหญ่) → รหัส 5 หลัก + ต้องมีชื่อสาขา
    const isBranch = company && buyer.branch !== "" && buyer.branch !== HEAD_OFFICE;
    if (isBranch && !BRANCH_CODE_PATTERN.test(buyer.branch)) {
      ctx.addIssue({ code: "custom", path: ["branch"], message: "รหัสสาขาต้องเป็นตัวเลข 5 หลัก" });
    }
    if (isBranch && !buyer.branch_name) {
      ctx.addIssue({ code: "custom", path: ["branch_name"], message: "กรุณากรอกชื่อสาขา" });
    }
    if (buyer.want_tax_invoice && !TAX_ID_PATTERN.test(buyer.tax_id)) {
      ctx.addIssue({ code: "custom", path: ["tax_id"], message: "เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก" });
    }
  }, { when: () => true })
  // ตรวจผ่านแล้ว: ล้างช่องที่ไม่ใช้กับประเภทนั้น
  //   บุคคลธรรมดา = ไม่มีผู้ติดต่อ / สาขา · นิติบุคคลไม่กรอกสาขา = สำนักงานใหญ่ · ไม่ขอใบกำกับภาษี = ไม่เก็บเลขผู้เสียภาษี
  .transform((buyer) => {
    const cleaned = { ...buyer };
    if (cleaned.contact_group === "person") {
      cleaned.contact_person = "";
      cleaned.branch = "";
      cleaned.branch_name = "";
    } else if (!cleaned.branch || cleaned.branch === HEAD_OFFICE) {
      cleaned.branch = HEAD_OFFICE;
      cleaned.branch_name = "";
    }
    if (!cleaned.want_tax_invoice) {
      cleaned.tax_id = "";
    }
    return cleaned;
  });

export type EstimateBuyerValues = z.infer<typeof estimateBuyerSchema>;

// ============================================================
// บล็อก 6: สาขา (ใช้ทั้งหน้าเว็บ และตอนส่ง FlowAccount)
// ============================================================
type BranchInfo = { branch?: string | null; branch_name?: string | null };

// รหัสสาขา (contactBranchCode ของรายชื่อลูกค้าใน FlowAccount) สำนักงานใหญ่ / บุคคลธรรมดา = ""
//   { branch: "00001" } → "00001" · { branch: "สำนักงานใหญ่" } → "" · { branch: "" } → ""
export function branchCode(b: BranchInfo) {
  if (!b.branch || b.branch === HEAD_OFFICE) {
    return "";
  }
  return b.branch;
}

// ข้อความสาขาบนเอกสาร = ชื่อสาขา + รหัส แบบเดียวกับที่หน้าเว็บ FlowAccount ทำ
//   FlowAccount พิมพ์ช่อง contactBranch ของเอกสารในวงเล็บตามตัวอักษร เช่น "บริษัท เอ จำกัด (บางนา 00001)"
//   (ทดสอบใน sandbox 2026-12-11: เอกสารไม่อ่านรหัสจากรายชื่อลูกค้า ต้องรวมเป็นข้อความเดียวเอง)
//   { branch: "00001", branch_name: "บางนา" } → "บางนา 00001"
//   { branch: "สำนักงานใหญ่" } → "สำนักงานใหญ่" · บุคคลธรรมดา { branch: "" } → ""
//   ข้อมูลเก่าที่ยังไม่มีชื่อสาขา { branch: "00001" } → "00001"
export function branchText(b: BranchInfo) {
  if (!b.branch) {
    return "";
  }
  if (b.branch === HEAD_OFFICE) {
    return HEAD_OFFICE;
  }
  if (!b.branch_name) {
    return b.branch;
  }
  return `${b.branch_name} ${b.branch}`;
}

// ============================================================
// บล็อก 7: ตัวช่วย
// ============================================================
// ข้อความ error แรก (แสดงทีละข้อ ลูกค้าแก้ทีละช่อง)
//   ผ่าน → null · ไม่ผ่าน → เช่น "กรุณากรอกเบอร์มือถือ"
export function firstError(result: { success: boolean; error?: z.ZodError }) {
  if (result.success || !result.error) {
    return null;
  }
  return result.error.issues[0].message;
}

// error แยกตามช่อง ใช้แสดงตัวแดงใต้ช่องที่ผิด (ช่องละ 1 ข้อความ เอาข้อแรกของช่องนั้น)
//   ผ่าน → {} · ไม่ผ่าน → เช่น { phone: "กรุณากรอกเบอร์มือถือ", email: "รูปแบบอีเมลไม่ถูกต้อง" }
export function fieldErrors(result: { success: boolean; error?: z.ZodError }) {
  const errors: Record<string, string> = {};
  if (result.success || !result.error) {
    return errors;
  }
  for (const issue of result.error.issues) {
    const field = String(issue.path[0]);
    if (!errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

// ข้อมูลที่ส่งมาต้องเป็น object ถ้าไม่ใช่ (ไม่ส่ง / ข้อความ / null) ให้ถือว่าว่างทุกช่อง
//   → ได้ error ภาษาไทย เช่น "กรุณากรอกชื่อ-นามสกุล" แทน error ภาษาอังกฤษของ Zod
export function asObject(input: unknown) {
  if (typeof input === "object" && input !== null && !Array.isArray(input)) {
    return input;
  }
  return {};
}
