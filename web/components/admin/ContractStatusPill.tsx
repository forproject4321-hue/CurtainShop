// ป้ายสถานะใบสัญญา ใช้ทั้งหน้ารายการและหน้ารายละเอียด (แก้ที่นี่ที่เดียว)
import { Pill } from "@/components/admin/list-ui";

// "pending" → ฟ้า (รอลูกค้า) · "signed" → เหลือง (ร้านต้องตรวจ) · "accepted" → เขียว
export function ContractStatusPill({ status }: { status: string }) {
  if (status === "signed") return <Pill color="amber">เซ็นแล้ว รอตรวจ</Pill>;
  if (status === "accepted") return <Pill color="emerald">ตรวจสอบแล้ว</Pill>;
  return <Pill color="blue">รอลูกค้าเซ็น</Pill>;
}
