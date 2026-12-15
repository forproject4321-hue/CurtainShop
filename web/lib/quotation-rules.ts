// กฎตรวจข้อมูลใบเสนอราคาที่หน้าเว็บส่งมา (Zod) ใช้ใน POST /api/admin/quotations และ PUT /api/admin/quotations/{id}
//   ตรวจแค่รูปร่างข้อมูล · กว้าง / สูง / จำนวน ให้ priceItems (lib/quotation.ts) ตรวจ จะได้ไม่มี 2 ที่
import { z } from "zod";
import { MAX_ROOM_NAME, MAX_ROOMS } from "./room";
import { estimateBuyerSchema } from "./buyer-rules";

export const MAX_PROJECT_NAME = 200;

// 1 การ์ดในฟอร์ม · ไม่รับราคา (server หาราคาจากตาราง product เอง)
const quotationItemSchema = z.object({
  product_id: z.number().int().min(0), // 0 = รางมาตรฐาน
  width: z.number().nullable(),
  height: z.number().nullable(),
  quantity: z.number(),
  room_name: z.string().max(MAX_ROOM_NAME, `ชื่อห้องยาวไม่เกิน ${MAX_ROOM_NAME} ตัวอักษร`).nullable(),
});

// { estimate_id: 39, 
// project_name: "บ้านคุณสมชาย", 
// set_count: 2, 
// items: [{ product_id: 4, width: 1.2, height: 1.5, quantity: 2, room_name: null }] 
//}
export const createQuotationSchema = z.object({
  estimate_id: z.number().int().min(1),
  project_name: z.string().max(MAX_PROJECT_NAME, `ชื่อโปรเจคยาวไม่เกิน ${MAX_PROJECT_NAME} ตัวอักษร`).optional(),
  // จำนวนชุด: แอดมินแก้ได้ (ค่าเริ่มต้นมาจากใบประเมิน) เลขเต็ม 1–MAX_ROOMS เหมือนหน้า LIFF
  set_count: z.number().int(`จำนวนชุดต้องเป็นเลข 1–${MAX_ROOMS}`).min(1, `จำนวนชุดต้องเป็นเลข 1–${MAX_ROOMS}`).max(MAX_ROOMS, `จำนวนชุดต้องเป็นเลข 1–${MAX_ROOMS}`),
  items: z.array(quotationItemSchema).min(1, "ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ"),
});

// แก้ไขใบเสนอราคา (PUT /api/admin/quotations/{id}) ฟอร์มเดียวกับตอนสร้าง + ข้อมูลลูกค้าบนเอกสาร
// { project_name: "บ้านคุณสมชาย",
//   set_count: 2,
//   items: [{ quotation_item_id: 12, product_id: 4, width: 1.2, height: 1.5, quantity: 2, room_name: null }],
//   customer: { contact_group: "person", name: "สมชาย ใจดี", phone: "0812345678", ... } }
//   quotation_item_id ติดลบ = การ์ดที่แอดมินกด "เพิ่มสินค้า" (ยังไม่มีใน DB) · server ไม่ได้ใช้ค่านี้ แค่รับไว้
export const updateQuotationSchema = z.object({
  project_name: z.string().max(MAX_PROJECT_NAME, `ชื่อโปรเจคยาวไม่เกิน ${MAX_PROJECT_NAME} ตัวอักษร`),
  set_count: createQuotationSchema.shape.set_count, // กฎเดียวกับตอนสร้าง
  items: z.array(quotationItemSchema.extend({ quotation_item_id: z.number().int() }))
    .min(1, "ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ"),
  customer: estimateBuyerSchema, // กฎเดียวกับที่ลูกค้ากรอกตอนส่งใบประเมิน (lib/buyer-rules.ts)
});
