"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BookOpen, Calculator, ClipboardList, FileSignature, FileText, HelpCircle, History, LayoutDashboard, LogOut, Menu, Receipt, Scissors, UserCog, Wrench, X,
} from "lucide-react";

// เมนูข้าง · adminOnly = เห็นเฉพาะ role admin (หน้านั้นเช็ก role ซ้ำบน server อีกชั้น ซ่อนเมนูอย่างเดียวไม่พอ)
export const NAV = [
  { href: "/admin", label: "ภาพรวม", icon: LayoutDashboard },
  { href: "/admin/estimates", label: "ใบประเมินราคา", icon: Calculator },
  { href: "/admin/quotations", label: "ใบเสนอราคา", icon: FileText },
  { href: "/admin/contracts", label: "ใบสัญญาซื้อขาย", icon: FileSignature },
  { href: "/admin/invoices", label: "ออกบิล / ใบเสร็จ", icon: Receipt },
  { href: "/admin/jobs", label: "งานและสถานะงาน", icon: ClipboardList },
  { href: "/admin/order-history", label: "ประวัติการสั่งซื้อ", icon: History },
  { href: "/admin/staff", label: "จัดการพนักงาน", icon: UserCog, adminOnly: true },
  { href: "/admin/technicians", label: "ช่างและตารางงาน", icon: Wrench },
  { href: "/admin/catalog", label: "Catalog", icon: BookOpen },
  { href: "/admin/qna", label: "คำถาม-คำตอบ", icon: HelpCircle },
];

// isAdmin มาจาก app/admin/layout.tsx (อ่าน role จากตาราง admin บน server)
export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/admin" ? path === href : path.startsWith(href));

  // เมนูหุบ/กาง (จอเล็กกว่า 1280px เช่น iPad)
  //   หุบ = แถบไอคอนแคบ 64px ให้เนื้อหาได้พื้นที่ · กด ☰ = กางทับเนื้อหา · กดเมนู / พื้นหลังมืด = หุบกลับ
  //   จอคอม (xl ขึ้นไป) กางเต็มตลอด ไม่มีปุ่ม ☰
  const [open, setOpen] = useState(false);
  // ข้อความที่ซ่อนตอนหุบ (ชื่อเมนู, ชื่อร้าน) · กางอยู่ หรือจอคอม = โชว์
  const showWhenOpen = open ? "" : "hidden xl:inline";
  // เมนูที่คนนี้เห็น: staff ไม่เห็นเมนูที่ adminOnly
  const visibleNav = NAV.filter((item) => isAdmin || !item.adminOnly);

  // กล่องยืนยันออกจากระบบ
  const [confirmOpen, setConfirmOpen] = useState(false); // เปิดกล่องอยู่ไหม
  const [loggingOut, setLoggingOut] = useState(false);   // กำลังรอ API (กันกดซ้ำ)
  const [logoutError, setLogoutError] = useState("");    // ข้อความเมื่อออกไม่สำเร็จ

  function openConfirm() {
    setLogoutError("");
    setConfirmOpen(true);
  }

  function closeConfirm() {
    if (loggingOut) return; // กำลังออกอยู่ ห้ามปิดกลางคัน
    setConfirmOpen(false);
  }

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    const response = await fetch("/api/admin/logout", { method: "POST" }).catch(() => null);
    if (!response?.ok) {
      // ลบ cookie ไม่สำเร็จ (เช่น เน็ตหลุด) → ยังไม่ออก ห้ามพาไปหน้า login เงียบๆ
      setLogoutError("ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      setLoggingOut(false);
      return;
    }
    window.location.href = "/admin/login";
  }

  return (
    <div className="w-0 sm:w-16 xl:w-56 shrink-0">
      {/* พื้นหลังมืดตอนกางบน iPad: กด = หุบ */}
      {open && <div className="fixed inset-0 z-30 bg-black/30 xl:hidden" onClick={() => setOpen(false)} />}
      {/* กาง = แผงเมนูทึบ · หุบบนมือถือ = เหลือแค่ปุ่ม ☰ ใส ไม่มีกรอบ · หุบบน iPad = แถบไอคอน 64px */}
      <aside className={`${open ? "fixed inset-y-0 left-0 z-40 w-56 shadow-xl bg-card border-r" : "fixed top-3 left-3 z-40 h-10 w-10 sm:static sm:h-full sm:w-16 sm:bg-card sm:border-r"} xl:static xl:h-full xl:w-56 xl:shadow-none xl:bg-card xl:border-r border-soft-line flex flex-col`}>
      {/* หัวเมนู: มือถือตอนหุบ = เหลือแค่ปุ่ม ☰ เต็มกล่องลอย */}
      <div className={`${open ? "px-4 py-4 border-b" : "h-full justify-center sm:h-auto sm:justify-start sm:px-4 sm:py-4 sm:border-b"} border-soft-line flex items-center gap-2.5`}>
        {/* โลโก้: หุบอยู่ = ซ่อน (ที่ไม่พอ เหลือแค่ปุ่ม ☰) */}
        <div className={`${open ? "flex" : "hidden xl:flex"} w-8 h-8 shrink-0 bg-primary rounded-xl items-center justify-center`}>
          <Scissors size={15} className="text-white" />
        </div>
        <div className={`${showWhenOpen} flex-1`}>
          <p className="font-serif font-bold text-sm leading-tight">พีดี ดีไซน์</p>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Admin Dashboard</p>
        </div>
        {/* ปุ่ม ☰ / ✕ เฉพาะจอเล็ก */}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? "หุบเมนู" : "กางเมนู"}
          className="xl:hidden mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
        >
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
      <nav className={`${open ? "" : "hidden sm:block"} flex-1 min-h-0 px-2.5 py-3 space-y-0.5 overflow-y-auto`}>
        {visibleNav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            title={label}
            onClick={() => setOpen(false)}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
              isActive(href) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon size={15} className="shrink-0" />
            <span className={showWhenOpen}>{label}</span>
          </Link>
        ))}
      </nav>
      <div className={`${open ? "" : "hidden sm:block"} border-t border-soft-line p-2.5 print:hidden`}>
        <button
          type="button"
          onClick={openConfirm}
          title="ออกจากระบบ"
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-red-50 hover:text-red-700"
        >
          <LogOut size={15} className="shrink-0" />
          <span className={showWhenOpen}>ออกจากระบบ</span>
        </button>
      </div>

      {/* กล่องยืนยันออกจากระบบ: กดพื้นหลังมืด / ปุ่มยกเลิก = ปิด */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          role="presentation"
          onClick={closeConfirm}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <LogOut size={20} />
            </div>
            <h2 id="logout-title" className="text-center font-serif text-lg font-bold">
              ออกจากระบบ?
            </h2>
            <p className="mt-1.5 text-center text-sm leading-6 text-muted-foreground">
              ต้องการออกจากระบบใช่หรือไม่ คุณจะต้องเข้าสู่ระบบใหม่เพื่อกลับมาใช้งานอีกครั้ง
            </p>

            {logoutError && (
              <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                {logoutError}
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={closeConfirm}
                disabled={loggingOut}
                className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold transition hover:bg-muted disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
              >
                {loggingOut ? "กำลังออก..." : "ออกจากระบบ"}
              </button>
            </div>
          </div>
        </div>
      )}
      </aside>
    </div>
  );
}
