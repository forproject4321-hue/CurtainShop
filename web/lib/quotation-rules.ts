// กฎตรวจข้อมูลใบเสนอราคาที่หน้าเว็บส่งมา (Zod) ใช้ใน POST /api/admin/quotations
//   ตรวจแค่รูปร่างข้อมูล · กว้าง / สูง / จำนวน ให้ priceItems (lib/quotation.ts) ตรวจ จะได้ไม่มี 2 ที่
import { z } from "zod";
import { MAX_ROOM_NAME } from "./room";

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
// items: [{ product_id: 4, width: 1.2, height: 1.5, quantity: 2, room_name: null }] 
//}
export const createQuotationSchema = z.object({
  estimate_id: z.number().int().min(1),
  project_name: z.string().max(MAX_PROJECT_NAME, `ชื่อโปรเจคยาวไม่เกิน ${MAX_PROJECT_NAME} ตัวอักษร`).optional(),
  items: z.array(quotationItemSchema).min(1, "ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ"),
});
