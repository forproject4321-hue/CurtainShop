// ข้อมูลลูกค้าที่ลูกค้าแก้ได้ (ตรวจฝั่งเซิร์ฟเวอร์)
//   parseProfile + saveProfile  = หน้าข้อมูลของฉัน (PUT /api/liff/me) เก็บในตาราง customer
//     name -> full_name, phone, address, email; zip_code -> details
//   parseEstimateBuyer          = ใบประเมินราคา (POST /api/liff/estimates) เก็บใน price_estimate.details.billing
//   กฎตรวจทั้งหมด (กรอกครบไหม, เบอร์, อีเมล, เลขผู้เสียภาษี ...) อยู่ใน lib/buyer-rules.ts ใช้ร่วมกับหน้าเว็บ
import "server-only";
import { pool } from "./db";
import { asObject, estimateBuyerSchema, firstError, profileSchema, type ProfileValues } from "./buyer-rules";
import type { Customer } from "./liff-auth";

// ---------- ข้อมูลของฉัน ----------

// ตรวจข้อมูลจากหน้าเว็บ
//   { name: " สมชาย ", phone: "081-234-5678", address: "กทม" } → { values: { name: "สมชาย", phone: "0812345678", ... } }
//   { name: "", ... }                                          → { error: "กรุณากรอกชื่อ-นามสกุล" }
export function parseProfile(input: unknown) {
  const result = profileSchema.safeParse(asObject(input));
  if (!result.success) {
    return { error: firstError(result) };
  }
  return { values: result.data };
}

// บันทึกลงตาราง customer (รวมกับ details เดิม เก็บเฉพาะช่องที่มีค่า) คืนแถวใหม่
export async function saveProfile(c: Customer, b: ProfileValues) {
  // รหัสไปรษณีย์ไม่มีคอลัมน์ของตัวเอง เก็บรวมในคอลัมน์ details (JSON)
  //   ก๊อปของเดิมมาก่อน เพื่อไม่ให้ข้อมูลอื่นที่เคยเก็บใน details หายไป (เช่น fa_contacts)
  //   { ...c.details } = กล่องใหม่ที่มีของเหมือน c.details ทุกอย่าง
  const details: Record<string, string> = { ...c.details };

  // อีเมลย้ายไปคอลัมน์ customer.email แล้ว → ลบของเก่าใน details ทิ้ง (ไม่ให้มี 2 ที่)
  delete details.email;

  // อีเมล: ปล่อยว่าง = null (ไม่เก็บ "" ค้างไว้)
  let email: string | null = null;
  if (b.email) {
    email = b.email;
  }

  // รหัสไปรษณีย์: กรอกมา = เก็บค่าใหม่ / ปล่อยว่าง = ลบออก
  if (b.zip_code) {
    details.zip_code = b.zip_code;
  } else {
    delete details.zip_code;
  }
  const r = await pool.query(
    `update customer set full_name = $1, phone = $2, address = $3, email = $4, details = $5 where customer_id = $6 returning *`,
    [b.name, b.phone, b.address, email, details, c.customer_id],
  );
  return r.rows[0] as Customer;
}

// ---------- ใบประเมินราคา ----------

// ตรวจข้อมูลผู้ซื้อ ผ่านแล้วได้ค่าที่ล้างช่องที่ไม่ใช้แล้ว (ดู estimateBuyerSchema)
//   { contact_group: "company", name: "บจก. เอ", contact_person: "", ... } → { error: "กรุณากรอกชื่อผู้ติดต่อ" }
//   { contact_group: "person", branch: "สาขา 1", ... ครบ }                → { values: { ..., branch: "" } }
export function parseEstimateBuyer(input: unknown) {
  const result = estimateBuyerSchema.safeParse(asObject(input));
  if (!result.success) {
    return { error: firstError(result) };
  }
  return { values: result.data };
}
