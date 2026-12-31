"use client";
// ปุ่ม ⋮ ท้ายแถว + เมนู "ยกเลิกใบแจ้งหนี้" (เฉพาะใบที่ยังไม่จ่าย)
//   ตอนนี้มีแค่หน้าตา: เมนูเปิด/ปิดได้ แต่ "ยกเลิกใบแจ้งหนี้" ยังไม่ทำอะไร
//   ท่าเดียวกับเมนูใน components/admin/EstimateContactControl.tsx
import { useEffect, useRef, useState } from "react";
import { EllipsisVertical } from "lucide-react";

const MENU_WIDTH = 176; // px ต้องเท่ากับ w-44 ข้างล่าง

export function InvoiceMenu({ serial }: { serial: string }) {
  // ตำแหน่งเมนูบนจอ (null = ปิดอยู่) · ไม่วางในตาราง เพราะกล่องตารางจะตัดเมนูของแถวล่างสุด
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    setMenuPosition(null);
  }

  // เลื่อนหน้า/ย่อขยายจอ = ปิดเมนู (ไม่งั้นเมนูลอยค้างผิดที่)
  useEffect(() => {
    if (!menuPosition) return;
    window.addEventListener("scroll", closeMenu, true); // true = จับการเลื่อนของทุกกล่อง ไม่ใช่แค่หน้า
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
    };
  }, [menuPosition]);

  function openMenu() {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    setMenuPosition({ top: rect.bottom + 4, left: rect.right - MENU_WIDTH }); // ใต้ปุ่ม ชิดขวาตรงกับปุ่ม
  }

  return (
    <>
      <button ref={buttonRef} type="button" onClick={openMenu}
        aria-haspopup="menu" aria-expanded={menuPosition !== null} aria-label={`ตัวเลือกเพิ่มเติมของใบ ${serial}`}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground cursor-pointer hover:bg-muted hover:text-foreground">
        <EllipsisVertical size={20} />
      </button>

      {menuPosition && (
        <>
          {/* พื้นที่ใสเต็มจอ: กดข้างนอกเมนู = ปิด */}
          <div className="fixed inset-0 z-40" onClick={closeMenu} />
          <div role="menu" style={{ top: menuPosition.top, left: menuPosition.left }}
            className="fixed z-50 w-44 rounded-xl bg-card p-1.5 shadow-popover">
            {/* TODO: เปิดหน้าต่างยืนยันยกเลิก (รอทำหลังบ้านยกเลิก) */}
            <button type="button" role="menuitem" onClick={closeMenu}
              className="min-h-11 w-full rounded-lg px-3 text-left text-base font-medium text-red-700 cursor-pointer hover:bg-red-50">
              ยกเลิกใบแจ้งหนี้
            </button>
          </div>
        </>
      )}
    </>
  );
}
