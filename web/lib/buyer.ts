// ข้อมูลลูกค้าที่ลูกค้าแก้ได้ (ตรวจฝั่งเซิร์ฟเวอร์)
//   parseProfile + saveProfile  = หน้าข้อมูลของฉัน (PUT /api/liff/me) เก็บในตาราง customer
//     name -> full_name, phone, address; email, zip_code -> details
//   parseEstimateBuyer          = ใบประเมินราคา (POST /api/liff/estimates) เก็บใน price_estimate.details.billing
//     บุคคลธรรมดา / นิติบุคคล คีย์ตรงกับช่อง contact* ของ FlowAccount (lib/documents.ts contactFields)
import "server-only";
import { pool } from "./db";
import type { Customer } from "./liff-auth";

// หยิบเฉพาะช่องที่ต้องใช้จากข้อมูลที่หน้าเว็บส่งมา แล้วทำความสะอาด
//   ช่องที่ไม่อยู่ใน keys = ทิ้ง (ไม่เชื่อข้อมูลจากหน้าเว็บ กันคนแอบส่งช่องแปลกๆ มา)
//   ทุกช่องที่ได้กลับไปเป็นข้อความเสมอ โค้ดถัดไปใช้ได้เลยไม่ต้องกลัว undefined
//   ตัวอย่าง input = { name: "  สมชาย ", phone: "081-234-5678", hack: "xxx" }
//          keys  = ["name", "phone", "email"]
//          ได้    { name: "สมชาย", phone: "0812345678", email: "" }
function read(input: Record<string, unknown> | undefined, keys: readonly string[]) {
  const result: Record<string, string> = {};

  for (const key of keys) {
    // หน้าเว็บอาจไม่ส่งอะไรมาเลย (input = undefined)
    let value: unknown = undefined;
    if (input !== undefined) {
      value = input[key];
    }

    // เป็นข้อความ = ตัดช่องว่างหน้า-หลังออก ("  สมชาย " → "สมชาย")
    // ไม่ได้ส่งมา หรือส่งมาเป็นอย่างอื่น (ตัวเลข, null) = ""
    if (typeof value === "string") {
      result[key] = value.trim();
    } else {
      result[key] = "";
    }
  }

  // เบอร์โทร: ลบขีดและช่องว่างออก ลูกค้าพิมพ์แบบไหนก็ได้ ("081-234 5678" → "0812345678")
  //   pattern [-\s] = ขีด หรือ ช่องว่าง / g = ลบทุกตัวที่เจอ ไม่ใช่แค่ตัวแรก
  result.phone = result.phone.replace(/[-\s]/g, "");

  return result;
}

// กฎที่ใช้ทั้งสองฟอร์ม
function commonError(b: Record<string, string>) {
  return !b.phone ? "กรุณากรอกเบอร์มือถือ"
    : !b.address ? "กรุณากรอกที่อยู่"
    : !/^0\d{8,9}$/.test(b.phone) ? "เบอร์มือถือต้องเป็นตัวเลข 9-10 หลัก ขึ้นต้นด้วย 0"
    : b.zip_code && !/^\d{5}$/.test(b.zip_code) ? "รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก"
    : b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) ? "รูปแบบอีเมลไม่ถูกต้อง"
    : b.name.length > 100 ? "ชื่อยาวเกิน 100 ตัวอักษร"
    : null;
}

// ---------- ข้อมูลของฉัน ----------

export function parseProfile(input: Record<string, unknown> | undefined) {
  const b = read(input, ["name", "phone", "address", "email", "zip_code"]);
  const error = !b.name ? "กรุณากรอกชื่อ-นามสกุล" : commonError(b);
  return error ? { error } : { values: b };
}

// บันทึกลงตาราง customer (รวมกับ details เดิม เก็บเฉพาะช่องที่มีค่า) คืนแถวใหม่
export async function saveProfile(c: Customer, b: Record<string, string>) {
  // อีเมลกับรหัสไปรษณีย์ไม่มีคอลัมน์ของตัวเอง เก็บรวมในคอลัมน์ details (JSON)
  //   ก๊อปของเดิมมาก่อน เพื่อไม่ให้ข้อมูลอื่นที่เคยเก็บใน details หายไป
  //   { ...c.details } = กล่องใหม่ที่มีของเหมือน c.details ทุกอย่าง
  const details: Record<string, string> = { ...c.details };

  // อีเมล: กรอกมา = เก็บค่าใหม่ / ปล่อยว่าง = ลบออก (ไม่เก็บ "" ค้างไว้)
  if (b.email) {
    details.email = b.email;
  } else {
    delete details.email;
  }

  // รหัสไปรษณีย์: กรอกมา = เก็บค่าใหม่ / ปล่อยว่าง = ลบออก
  if (b.zip_code) {
    details.zip_code = b.zip_code;
  } else {
    delete details.zip_code;
  }
  const r = await pool.query(
    `update customer set full_name = $1, phone = $2, address = $3, details = $4 where customer_id = $5 returning *`,
    [b.name, b.phone, b.address, details, c.customer_id],
  );
  return r.rows[0] as Customer;
}

// ---------- ใบประเมินราคา ----------

//   want_tax_invoice = ลูกค้าติ๊ก "ขอใบกำกับภาษี" ต้องมีเลขผู้เสียภาษี
export function parseEstimateBuyer(input: Record<string, unknown> | undefined) {
  const b = read(input, ["name", "contact_person", "phone", "address", "tax_id", "branch", "email", "zip_code"]);
  b.contact_group = input?.contact_group === "company" ? "company" : "person";
  const company = b.contact_group === "company";
  const wantTaxInvoice = input?.want_tax_invoice === true;
  if (!company) {
    b.contact_person = ""; b.branch = "";
  } 
  else if (!b.branch) 
    b.branch = "สำนักงานใหญ่";
  if (!wantTaxInvoice) 
    b.tax_id = "";

  const error =
    !b.name ? (company ? "กรุณากรอกชื่อธุรกิจ" : "กรุณากรอกชื่อ-นามสกุล")
    : company && !b.contact_person ? "กรุณากรอกชื่อผู้ติดต่อ"
    : wantTaxInvoice && !/^\d{13}$/.test(b.tax_id) ? "เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"
    : commonError(b);
  return error ? { error } : { values: { ...b, want_tax_invoice: wantTaxInvoice } };
}