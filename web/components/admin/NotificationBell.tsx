"use client";
// กระดิ่งแจ้งเตือนแอดมิน (Use Case 22) — ตอนนี้มีแค่หน้าตา ยังไม่ดึงข้อมูล
//   ยกหน้าตามาจาก CurtainShop-mock/components/admin/NotificationBell.tsx
//   TODO: ต่อ API /api/admin/notifications (ยังไม่ได้ทำ) แล้วค่อยใส่เลขวงแดง + รายการแจ้งเตือน ตามแบบใน mock
import { useState } from "react";
import { Bell } from "lucide-react";

export function NotificationBell() {
  const [open, setOpen] = useState(false); // กล่องแจ้งเตือนเปิดอยู่ไหม

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="แจ้งเตือน"
        aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Bell size={20} />
      </button>

      {open && (
        <>
          {/* พื้นที่ใสเต็มจอ: กดข้างนอกกล่อง = ปิด */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-2 w-80 max-h-96 overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
            <p className="border-b border-border px-4 py-3 font-semibold">แจ้งเตือน</p>
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">ไม่มีแจ้งเตือน</p>
          </div>
        </>
      )}
    </div>
  );
}
