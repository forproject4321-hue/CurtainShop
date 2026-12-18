"use client";
import { usePathname } from "next/navigation";
import { NAV } from "./Sidebar";
//import { NotificationBell } from "./NotificationBell";

export function TopBar({ avatar }: { avatar: React.ReactNode }) {
  const path = usePathname();
  // ชื่อหน้า = เมนูที่ path ตรงกันยาวที่สุด เช่น /admin/quotations/22 -> ใบเสนอราคา
  const current = NAV.filter((n) => path === n.href || path.startsWith(`${n.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];

  // มือถือ: เว้นซ้าย 64px ให้ปุ่ม ☰ ของเมนู (Sidebar.tsx) ไม่ทับชื่อหน้า
  return (
    <header className="h-16 shrink-0 bg-card border-b border-border pl-16 pr-4 sm:px-6 flex items-center justify-between print:hidden">
      <p className="text-base font-semibold">{current?.label ?? ""}</p>
      <div className="flex items-center gap-3">
        {/* <NotificationBell /> */}
        {avatar}
      </div>
    </header>
  );
}
