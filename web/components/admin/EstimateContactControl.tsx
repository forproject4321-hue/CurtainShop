"use client";
// ปุ่มเลือกสถานะการติดต่อลูกค้า (ยังไม่ได้ติดต่อ / ติดต่อแล้ว) ในหน้าใบประเมินราคา
//   หน้าตา: ป้ายมีจุดสี + ▾ กดแล้วเมนูเด้งลงมาให้เลือก (แบบ B ใน docs/design-mockups/estimates-actions-options.png)
//   เลือกแล้วเปลี่ยนทันที (ไม่ต้องรอ server) ถ้าบันทึกไม่สำเร็จ เด้งกลับค่าเดิม + แสดงข้อความ
//   อยู่ในแถวที่กดทั้งแถวได้ (ClickableRow) → กันคลิกในนี้ไม่ให้ไหลไปเปิดหน้ารายละเอียด

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";

// ตัวเลือกในเมนู: value = ค่าที่ส่งไป API · dot = สีจุดหน้าข้อความ
const OPTIONS = [
  { value: false, label: "ยังไม่ได้ติดต่อ", dot: "bg-amber-500" },
  { value: true, label: "ติดต่อแล้ว", dot: "bg-blue-600" },
];

export function EstimateContactControl({ estimateId, isContacted }: { estimateId: number; isContacted: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(isContacted);
  const [busy, setBusy] = useState(false);   // กำลังบันทึก (กดซ้ำไม่ได้)
  const [error, setError] = useState("");
  // ตำแหน่งเมนูบนจอ (null = ปิดอยู่)
  //   ใช้ตำแหน่งบนจอ (fixed) ไม่วางในตาราง เพราะกล่องตารางเลื่อนซ้ายขวาได้ เมนูแถวล่างๆ จะโดนตัดหาย
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // เมนูเปิดอยู่แล้วเลื่อนหน้า/ย่อขยายจอ = ปิดเมนู (ไม่งั้นเมนูลอยค้างผิดที่)
  useEffect(() => {
    if (!menuPosition) return;
    function closeMenu() {
      setMenuPosition(null);
    }
    window.addEventListener("scroll", closeMenu, true); // true = จับการเลื่อนของทุกกล่อง ไม่ใช่แค่หน้า
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
    };
  }, [menuPosition]);

  function toggleMenu() {
    if (menuPosition) {
      setMenuPosition(null);
      return;
    }
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    setMenuPosition({ top: rect.bottom + 6, left: rect.left }); // ใต้ปุ่ม 6px ชิดซ้ายตรงกับปุ่ม
  }

  async function updateContactStatus(nextValue: boolean) {
    setMenuPosition(null);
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

  // ตัวเลือกที่เลือกอยู่ตอนนี้ (ไว้โชว์บนปุ่ม)
  let current = OPTIONS[0];
  if (value) current = OPTIONS[1];

  return (
    // หยุดคลิกไม่ให้ไหลขึ้นไปที่แถว (แถวกดแล้วเปิดหน้ารายละเอียด)
    <div className="flex flex-col items-start gap-1" onClick={(event) => event.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleMenu}
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={menuPosition !== null}
        aria-label={`สถานะการติดต่อ: ${current.label} (กดเพื่อเปลี่ยน)`}
        className="inline-flex items-center gap-2 rounded-full border border-soft-line bg-card px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-muted disabled:cursor-wait disabled:opacity-60"
      >
        <span className={`h-2 w-2 rounded-full ${current.dot}`} />
        {busy ? "กำลังบันทึก..." : current.label}
        <ChevronDown size={15} className="text-muted-foreground" />
      </button>

      {menuPosition && (
        <>
          {/* พื้นที่ใสเต็มจอ: กดข้างนอกเมนู = ปิด */}
          <div className="fixed inset-0 z-40" onClick={() => setMenuPosition(null)} />
          <div
            role="menu"
            style={{ top: menuPosition.top, left: menuPosition.left }}
            className="fixed z-50 w-52 rounded-xl bg-card p-1.5 shadow-popover"
          >
            {OPTIONS.map((option) => (
              <button
                key={option.label}
                type="button"
                role="menuitemradio"
                aria-checked={option.value === value}
                onClick={() => updateContactStatus(option.value)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted ${
                  option.value === value ? "bg-row-hover font-semibold" : ""
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${option.dot}`} />
                <span className="flex-1">{option.label}</span>
                {option.value === value && <Check size={15} className="text-primary" />}
              </button>
            ))}
          </div>
        </>
      )}

      {error && <p role="alert" className="max-w-56 text-xs text-red-700">{error}</p>}
    </div>
  );
}
