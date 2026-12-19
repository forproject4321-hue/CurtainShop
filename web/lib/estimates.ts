// ใบประเมินราคาฝั่งแอดมิน (Use Case 12 ประเมินขนาดหน้างาน) ดึง/แก้ด้วย Prisma
//   ลำดับตาม Activity Diagram (ภาพที่ 3-4): ลูกค้าส่งใบประเมิน → แอดมินติดต่อลูกค้า → วัดหน้างาน → ทำใบเสนอราคา
//   ขั้นตอน (stage) ของใบประเมิน:
//     new       = ยังไม่ได้ติดต่อลูกค้า
//     contacted = ติดต่อแล้ว รอวัดหน้างาน/ทำใบเสนอราคา
//     quoted    = ทำใบเสนอราคาแล้ว (สถานะติดต่อไม่สำคัญแล้ว)
import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export type Stage = "new" | "contacted" | "quoted";

// หน้าตาของแต่ละขั้นตอน (หน้ารายการ + หน้ารายละเอียด ใช้ร่วมกัน)
//   label = ข้อความป้าย · color = สีป้าย
export const STAGE_STYLE: Record<Stage, { label: string; color: "amber" | "blue" | "emerald" }> = {
  new: { label: "ยังไม่ได้ติดต่อ", color: "amber" },
  contacted: { label: "ติดต่อแล้ว · รอวัดหน้างาน", color: "blue" },
  quoted: { label: "ทำใบเสนอราคาแล้ว", color: "emerald" },
};

// แท็บในหน้า: todo = ยังไม่ได้ติดต่อ · contacted = ติดต่อแล้ว · done = ทำใบเสนอราคาแล้ว · all = ทั้งหมด
export const TABS = ["todo", "contacted", "done", "all"] as const;
export type Tab = (typeof TABS)[number];

// เงื่อนไข Prisma ของแต่ละแท็บ (ใช้ทั้งนับจำนวนและดึงรายการ ให้ตรงกันเสมอ)
const TAB_WHERE: Record<Tab, Prisma.price_estimateWhereInput> = {
  todo: { quotation: null, is_contacted: false },
  contacted: { quotation: null, is_contacted: true },
  done: { quotation: { isNot: null } },
  all: {},
};

// เงื่อนไขค้นหา (ช่องค้นหาบนแถบด้านบน ?q=) ค้นในชื่อลูกค้า ชื่อ LINE เบอร์โทร เลขที่ใบประเมิน
//   ไม่สนตัวพิมพ์เล็ก/ใหญ่ · ไม่ได้ค้น ("") = ไม่กรอง
//   "สมชาย" → ชื่อจริงหรือชื่อ LINE มีคำว่าสมชาย · "0812" → เบอร์มี 0812 · "31" หรือ "#31" → ใบเลขที่ 31 ด้วย
function searchWhere(search: string): Prisma.price_estimateWhereInput {
  if (search === "") return {};

  let keyword = search;
  if (keyword.startsWith("#")) keyword = keyword.slice(1); // "#31" → "31" (เลขที่โชว์ในตารางมี # นำหน้า)

  const conditions: Prisma.price_estimateWhereInput[] = [
    { customer: { full_name: { contains: keyword, mode: "insensitive" } } },
    { customer: { display_name: { contains: keyword, mode: "insensitive" } } },
    { customer: { phone: { contains: keyword } } },
  ];
  // พิมพ์เป็นตัวเลขล้วน = อาจเป็นเลขที่ใบประเมิน
  const estimateId = Number(keyword);
  if (Number.isSafeInteger(estimateId) && estimateId > 0) conditions.push({ estimate_id: estimateId });

  return { OR: conditions };
}

// ขั้นตอนของใบประเมิน
//   มีใบเสนอราคาแล้ว → "quoted" · ติดต่อแล้ว → "contacted" · ยังไม่ติดต่อ → "new"
export function stageOf(estimate: { quotation_id: number | null; is_contacted: boolean }): Stage {
  if (estimate.quotation_id !== null) return "quoted";
  if (estimate.is_contacted) return "contacted";
  return "new";
}

export type EstimateRow = {
  estimate_id: number;
  customer: string;            // ชื่อจริง ไม่มี = ชื่อ LINE
  display_name: string;        // ชื่อใน LINE
  phone: string | null;
  item_count: number;          // จำนวนรายการสินค้าในใบประเมิน
  set_count: number;
  method: string;              // "ai" = AI วัดจากรูป · "manual" = ลูกค้ากรอกเอง
  total_price: number;         // ราคาประเมินเบื้องต้น (บาท)
  created_at: Date;
  is_contacted: boolean;
  quotation_id: number | null; // ใบเสนอราคาที่ทำจากใบประเมินนี้ (ยังไม่ทำ = null)
  flowaccount_serial: string | null;
};

// จำนวนใบในแต่ละแท็บ เช่น { todo: 3, contacted: 1, done: 5, all: 9 } (นับเฉพาะใบที่ตรงกับคำค้น)
export async function countByTab(search: string): Promise<Record<Tab, number>> {
  const [todo, contacted, done, all] = await Promise.all(
    TABS.map((tab) => prisma.price_estimate.count({ where: { AND: [TAB_WHERE[tab], searchWhere(search)] } })),
  );
  return { todo, contacted, done, all };
}

// รายการใบประเมินของแท็บนั้น ทีละหน้า (skip = ข้ามกี่แถว, take = เอากี่แถว จาก lib/pagination.ts)
//   แท็บ "ยังไม่ได้ติดต่อ" เรียงเก่าสุดก่อน (ใครรอนานสุดต้องติดต่อก่อน) · แท็บอื่นเรียงใหม่สุดก่อน
//   เรียงตาม estimate_id ซ้ำอีกชั้น กันใบที่ส่งมาเวลาเดียวกันสลับที่ระหว่างหน้า (โผล่ซ้ำ/หายตอนเปลี่ยนหน้า)
//   search = คำค้น ("" = ไม่กรอง)
export async function listEstimates(tab: Tab, search: string, skip: number, take: number): Promise<EstimateRow[]> {
  const direction = tab === "todo" ? "asc" : "desc";
  const rows = await prisma.price_estimate.findMany({
    where: { AND: [TAB_WHERE[tab], searchWhere(search)] },
    orderBy: [{ created_at: direction }, { estimate_id: direction }],
    skip,
    take,
    select: {
      estimate_id: true,
      set_count: true,
      method: true,
      total_price: true,
      created_at: true,
      is_contacted: true,
      customer: { select: { full_name: true, display_name: true, phone: true } },
      quotation: { select: { quotation_id: true, flowaccount_serial: true } },
      _count: { select: { price_estimate_item: true } },
    },
  });

  return rows.map((row) => ({
    estimate_id: row.estimate_id,
    customer: row.customer.full_name || row.customer.display_name,
    display_name: row.customer.display_name,
    phone: row.customer.phone,
    item_count: row._count.price_estimate_item,
    set_count: row.set_count,
    method: row.method,
    total_price: Number(row.total_price),
    created_at: row.created_at,
    is_contacted: row.is_contacted,
    quotation_id: row.quotation?.quotation_id ?? null,
    flowaccount_serial: row.quotation?.flowaccount_serial ?? null,
  }));
}

// เปลี่ยนสถานะการติดต่อ คืนแถวที่แก้แล้ว · ไม่พบใบประเมินนี้ = null
//   ใช้ updateMany เพราะไม่ error เมื่อไม่พบแถว (update ธรรมดาจะ throw)
export async function setContacted(estimateId: number, isContacted: boolean) {
  const result = await prisma.price_estimate.updateMany({
    where: { estimate_id: estimateId },
    data: { is_contacted: isContacted },
  });
  if (result.count === 0) return null;
  return { estimate_id: estimateId, is_contacted: isContacted };
}
