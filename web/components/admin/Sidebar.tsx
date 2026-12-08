"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BookOpen, Calculator, ClipboardList, FileSignature, FileText, HelpCircle, History, LayoutDashboard, LogOut, Receipt, Scissors, Wrench,
} from "lucide-react";

export const NAV = [
  { href: "/admin", label: "ภาพรวม", icon: LayoutDashboard },
  { href: "/admin/estimates", label: "ใบประเมินราคา", icon: Calculator },
  { href: "/admin/quotations", label: "ใบเสนอราคา", icon: FileText },
  { href: "/admin/contracts", label: "ใบสัญญาซื้อขาย", icon: FileSignature },
  { href: "/admin/invoices", label: "ออกบิล / ใบเสร็จ", icon: Receipt },
  { href: "/admin/jobs", label: "งานและสถานะงาน", icon: ClipboardList },
  { href: "/admin/order-history", label: "ประวัติการสั่งซื้อ", icon: History },
  { href: "/admin/technicians", label: "ช่างและตารางงาน", icon: Wrench },
  { href: "/admin/catalog", label: "Catalog", icon: BookOpen },
  { href: "/admin/qna", label: "คำถาม-คำตอบ", icon: HelpCircle },
];
export function Sidebar() {
  const path = usePathname();
  const isActive = (href: string) => (href === "/admin" ? path === href : path.startsWith(href));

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
    <aside className="w-56 shrink-0 bg-card border-r border-border flex flex-col">
      <div className="px-4 py-4 border-b border-border flex items-center gap-2.5">
        <div className="w-8 h-8 bg-primary rounded-xl flex items-center justify-center">
          <Scissors size={15} className="text-white" />
        </div>
        <div>
          <p className="font-serif font-bold text-sm leading-tight">ร้านผ้าม่าน</p>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Admin Dashboard</p>
        </div>
      </div>
      <nav className="flex-1 px-2.5 py-3 space-y-0.5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
              isActive(href) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon size={15} />
            {label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-border p-3 print:hidden">
        <button
          type="button"
          onClick={openConfirm}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-red-50 hover:text-red-700"
        >
          <LogOut size={15} />
          ออกจากระบบ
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
  );
}
