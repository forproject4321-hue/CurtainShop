// ป้ายสถานะใบแจ้งหนี้ (1 ใบมีป้ายเดียว) · ที่มาของแต่ละป้ายดูตารางใน docs/design-mockups/cash-payment.png
import { Pill } from "@/components/admin/list-ui";

// "paid" → เขียว · "overdue" → แดง · "waiting" → เหลือง
export function InvoiceStatusPill({ status }: { status: string }) {
  if (status === "paid") return <Pill color="emerald">ชำระแล้ว</Pill>;
  if (status === "overdue") return <Pill color="red">เกินกำหนด</Pill>;
  return <Pill color="amber">รอชำระ</Pill>;
}
