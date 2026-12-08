"use client";
// สวิตช์สถานะการติดต่อลูกค้า (ยังไม่ได้ติดต่อ / ติดต่อแล้ว) ในหน้าใบประเมินราคา
//   มีหัวข้อ "สถานะการติดต่อ" กำกับ ให้เห็นชัดว่าเป็นการเปลี่ยนสถานะ ไม่ใช่ปุ่มโทรหาลูกค้า
//   กดแล้วเปลี่ยนสีทันที (ไม่ต้องรอ server) ถ้าบันทึกไม่สำเร็จ เด้งกลับค่าเดิม + แสดงข้อความ

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock } from "lucide-react";

// คลาสของปุ่มแต่ละฝั่ง: ฝั่งที่เลือกอยู่ใช้สีของมัน ฝั่งที่ไม่ได้เลือกเป็นสีพื้น
function optionClass(active: boolean, activeStyle: string) {
  const base = "inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-wait";
  if (active) return `${base} ${activeStyle}`;
  return `${base} bg-card text-muted-foreground hover:bg-muted`;
}

export function EstimateContactControl({ estimateId, isContacted }: { estimateId: number; isContacted: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(isContacted);
  const [busy, setBusy] = useState(false);   // กำลังบันทึก (กดซ้ำไม่ได้)
  const [error, setError] = useState("");

  async function updateContactStatus(nextValue: boolean) {
    if (nextValue === value) return;
    const previousValue = value;
    setValue(nextValue);
    setBusy(true);
    setError("");

    const response = await fetch(`/api/admin/estimates/${estimateId}/contacted`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_contacted: nextValue }),
    }).catch(() => null);

    if (!response?.ok) {
      // บันทึกไม่สำเร็จ (เช่น เน็ตหลุด, session หมดอายุ) → กลับค่าเดิม
      const result = await response?.json().catch(() => ({}));
      setValue(previousValue);
      setError(result?.error ?? "เปลี่ยนสถานะการติดต่อไม่สำเร็จ");
      setBusy(false);
      return;
    }
    setBusy(false);
    router.refresh(); // โหลดข้อมูลหน้าใหม่ ใบประเมินจะย้ายไปแท็บที่ถูกต้อง
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">สถานะการติดต่อ {busy && "· กำลังบันทึก..."}</p>
      <div role="radiogroup" aria-label="สถานะการติดต่อ" className="inline-flex overflow-hidden rounded-lg border border-border">
        <button type="button" role="radio" aria-checked={!value} disabled={busy}
          onClick={() => updateContactStatus(false)}
          className={optionClass(!value, "bg-amber-500 text-white")}>
          <Clock size={15} /> ยังไม่ได้ติดต่อ
        </button>
        <button type="button" role="radio" aria-checked={value} disabled={busy}
          onClick={() => updateContactStatus(true)}
          className={`border-l border-border ${optionClass(value, "bg-blue-600 text-white")}`}>
          <Check size={15} /> ติดต่อแล้ว
        </button>
      </div>
      {error && <p role="alert" className="max-w-56 text-xs text-red-700">{error}</p>}
    </div>
  );
}
