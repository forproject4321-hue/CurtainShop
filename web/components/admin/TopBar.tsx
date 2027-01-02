"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { NAV } from "./Sidebar";
import { NotificationBell } from "./NotificationBell";

// บล็อก 1: หน้าที่ค้นหาได้ + ข้อความในช่องค้นหา
//   ช่องค้นหาค้นในรายการของหน้าที่เปิดอยู่ (ส่ง ?q= ไปให้หน้านั้นกรองเอง)
//   หน้าที่ไม่อยู่ในรายการนี้ = ไม่แสดงช่องค้นหา (ยังค้นไม่ได้ ไม่โชว์ให้งง)
//   เพิ่มหน้าใหม่: ใส่ path ที่นี่ + ให้หน้านั้นอ่าน searchParams.q
const SEARCH_PLACEHOLDER: Record<string, string> = {
  "/admin/quotations": "ค้นหาเลขที่ ลูกค้า โครงการ",
  "/admin/estimates": "ค้นหาชื่อลูกค้า ชื่อ LINE เบอร์โทร เลขที่",
  "/admin/contracts": "ค้นหาเลขที่ ลูกค้า โครงการ",
  "/admin/invoices": "ค้นหาชื่อลูกค้า เลขที่ใบแจ้งหนี้",
  "/admin/jobs": "ค้นหาเลขที่ ลูกค้า โครงการ",
};

export function TopBar({ avatar }: { avatar: React.ReactNode }) {
  const path = usePathname();
  // ชื่อหน้า = เมนูที่ path ตรงกันยาวที่สุด เช่น /admin/quotations/22 -> ใบเสนอราคา
  const current = NAV.filter((n) => path === n.href || path.startsWith(`${n.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const placeholder = SEARCH_PLACEHOLDER[path];

  // มือถือ: เว้นซ้าย 64px ให้ปุ่ม ☰ ของเมนู (Sidebar.tsx) ไม่ทับชื่อหน้า
  // ซ้าย = ชื่อหน้า · ขวา = ช่องค้นหา กระดิ่ง รูปแอดมิน
  return (
    <header className="h-16 shrink-0 bg-card border-b border-soft-line pl-16 pr-4 sm:px-6 flex items-center gap-4 print:hidden">
      {/* มือถือ + มีช่องค้นหา: ซ่อนชื่อหน้า (ในหน้ามีหัวข้ออยู่แล้ว) ให้ช่องค้นหาได้ที่ */}
      <p className={`text-base font-semibold whitespace-nowrap ${placeholder ? "hidden sm:block" : ""}`}>{current?.label ?? ""}</p>
      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-3 sm:flex-none sm:gap-6">
        {placeholder && <SearchBox placeholder={placeholder} />}
        <NotificationBell />
        {avatar}
      </div>
    </header>
  );
}

// บล็อก 2: ช่องค้นหา
//   พิมพ์แล้วหยุด 0.3 วินาที = ค้นเลย ไม่ต้องกด Enter (กด Enter ก็ได้ ค้นทันที)
//     ไปหน้าเดิมพร้อม ?q=คำค้น (เก็บแท็บ/วิธีเรียงไว้ กลับไปหน้า 1)
//   กด ✕ = ล้างคำค้น

// รอให้หยุดพิมพ์กี่มิลลิวินาทีค่อยค้น: พิมพ์ "สมชาย" รวดเดียว = ค้นครั้งเดียว ไม่ใช่ 5 ครั้ง
const SEARCH_DELAY_MS = 300;

function SearchBox({ placeholder }: { placeholder: string }) {
  const router = useRouter();
  const path = usePathname();
  const searchParams = useSearchParams();
  const currentSearch = searchParams.get("q") ?? "";
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // ตัวจับเวลารอหยุดพิมพ์

  // ออกจากหน้านี้ระหว่างรอค้น = ยกเลิกตัวจับเวลา
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // คำค้นใน URL เปลี่ยนจากที่อื่น (เช่น กดย้อนกลับ) → ให้ช่องโชว์ตาม
  //   แต่ถ้ากำลังพิมพ์อยู่ (ช่องโฟกัสอยู่) ไม่แตะ ไม่งั้นตัวที่เพิ่งพิมพ์จะหาย
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (document.activeElement === input) return;
    input.value = currentSearch;
  }, [currentSearch]);

  // ไปหน้าเดิมด้วยคำค้นใหม่ ("สมชาย" → /admin/quotations?tab=waiting&q=สมชาย · "" → ลบ q ออก)
  function goSearch(keyword: string) {
    if (keyword === currentSearch) return; // คำค้นเดิม ไม่ต้องโหลดใหม่
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page"); // ผลค้นใหม่ เริ่มหน้า 1
    if (keyword) params.set("q", keyword);
    else params.delete("q");
    const query = params.toString();
    // replace = แทนที่ลิงก์เดิม ไม่เพิ่มประวัติ (กดย้อนกลับจะไม่ไล่ทีละคำค้นที่เคยพิมพ์)
    if (query === "") router.replace(path);
    else router.replace(`${path}?${query}`);
  }

  // พิมพ์แต่ละตัว = เริ่มนับเวลาใหม่ · หยุดพิมพ์ครบ SEARCH_DELAY_MS = ค้น
  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const keyword = event.target.value.trim();
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => goSearch(keyword), SEARCH_DELAY_MS);
  }

  // กด Enter = ค้นทันที ไม่ต้องรอ
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timerRef.current) clearTimeout(timerRef.current);
    goSearch((inputRef.current?.value ?? "").trim());
  }

  function clearSearch() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (inputRef.current) inputRef.current.value = "";
    goSearch("");
  }

  return (
    <form onSubmit={handleSubmit} role="search" className="relative min-w-0 flex-1 sm:w-80 sm:flex-none lg:w-96">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        name="q"
        defaultValue={currentSearch}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-xl border border-border bg-muted/40 pl-9 pr-10 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-card [&::-webkit-search-cancel-button]:hidden"
      />
      {/* มีคำค้นอยู่ = ปุ่ม ✕ ล้าง */}
      {currentSearch && (
        <button
          type="button"
          onClick={clearSearch}
          aria-label="ล้างคำค้น"
          className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={14} />
        </button>
      )}
    </form>
  );
}
