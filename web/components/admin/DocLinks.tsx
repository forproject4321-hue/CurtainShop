// ปุ่ม "ดู" (หน้าแชร์ของ FlowAccount) และ "ส่งออก PDF" (Use Case 16)
//   ไม่โชว์เลขที่ซ้ำ เพราะหัวหน้าเขียนเลขที่ไว้แล้ว เช่น "ใบเสนอราคา QT202612170002"
//   ยังไม่มีใบใน FA (ไม่มี recordId / serial) = ไม่มีปุ่ม
//   ส่งออกได้แค่ PDF อย่างเดียว (ตัดรูปภาพออกแล้ว) จึงเป็นปุ่มเดียว ไม่ต้องกางตัวเลือก
import { Eye, FileDown } from "lucide-react";
import type { DocType } from "@/lib/flowaccount";

export function DocLinks({ docType, recordId, serial, size = "md" }: {
  docType: DocType; recordId: string | number | null; serial: string | null; size?: "md" | "lg";
}) {
  if (!recordId || !serial) return null;

  const base = `/api/admin/flowaccount/${docType}/${recordId}`;
  const icon = size === "lg" ? 15 : 13;
  const btn = `inline-flex items-center gap-1.5 rounded-xl border border-soft-line bg-card font-medium hover:border-primary hover:text-primary ${
    size === "lg" ? "px-3.5 py-2 text-sm" : "px-2 py-0.5 text-xs"}`;

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <a href={`${base}/link`} target="_blank" rel="noopener noreferrer" className={btn} title="ดูเอกสารใน FlowAccount">
        <Eye size={icon} /> ดู
      </a>
      <a href={`${base}/pdf?serial=${encodeURIComponent(serial)}`} target="_blank" rel="noopener noreferrer"
        className={btn} title="ส่งออกเป็นไฟล์ PDF">
        <FileDown size={icon} /> ส่งออก PDF
      </a>
    </span>
  );
}
