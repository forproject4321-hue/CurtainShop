// ปุ่มเปลี่ยนหน้าของรายการ ‹ ก่อนหน้า  1 … 5 6 7 … 12  ถัดไป ›  (ใช้ร่วมกันทุกหน้ารายการ)
//   เป็นลิงก์ ?page= ล้วน (Server Component) กดแล้ว server ดึงเฉพาะหน้านั้นจากฐานข้อมูล
//   มีหน้าเดียว = ไม่แสดงปุ่ม แสดงแค่จำนวนแถว
//   query = ค่าอื่นใน URL ที่ต้องเก็บไว้ตอนเปลี่ยนหน้า เช่น { tab: "done" }
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ELLIPSIS, pageNumbers } from "@/lib/pagination";

type PaginationProps = {
  page: number;                                   // หน้าปัจจุบัน (เริ่มที่ 1)
  totalPages: number;
  totalRows: number;
  from: number;                                   // แถวแรกของหน้านี้ เช่น 21
  to: number;                                     // แถวสุดท้ายของหน้านี้ เช่น 40
  basePath: string;                               // เช่น "/admin/estimates"
  query?: Record<string, string | undefined>;     // ค่าอื่นใน URL เช่น { tab: "done" }
};

// ลิงก์ของหน้านั้น: หน้า 1 ไม่ใส่ ?page= (URL สั้น ตรงกับลิงก์จากเมนู)
//   ("/admin/estimates", 3, { tab: "done" }) → "/admin/estimates?tab=done&page=3"
//   ("/admin/estimates", 1, {})              → "/admin/estimates"
function pageHref(basePath: string, page: number, query: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  if (search === "") return basePath;
  return `${basePath}?${search}`;
}

const BUTTON = "inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-lg border px-3 text-sm font-medium transition-colors";
const BUTTON_IDLE = `${BUTTON} border-border bg-card text-foreground hover:bg-muted`;
const BUTTON_ACTIVE = `${BUTTON} border-primary bg-primary text-primary-foreground`;
const BUTTON_DISABLED = `${BUTTON} border-border bg-card text-muted-foreground opacity-50 cursor-not-allowed`;

export function Pagination({ page, totalPages, totalRows, from, to, basePath, query = {} }: PaginationProps) {
  if (totalRows === 0) return null;

  return (
    <nav aria-label="เปลี่ยนหน้า" className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <p className="text-sm text-muted-foreground">
        แสดง <span className="tabular-nums">{from}–{to}</span> จาก <span className="tabular-nums">{totalRows}</span> รายการ
      </p>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {page > 1 ? (
            <Link href={pageHref(basePath, page - 1, query)} className={BUTTON_IDLE} rel="prev">
              <ChevronLeft size={16} /> ก่อนหน้า
            </Link>
          ) : (
            <span aria-disabled="true" className={BUTTON_DISABLED}><ChevronLeft size={16} /> ก่อนหน้า</span>
          )}

          {pageNumbers(page, totalPages).map((number, index) => {
            if (number === ELLIPSIS) {
              return <span key={`gap-${index}`} className="px-1 text-muted-foreground">{ELLIPSIS}</span>;
            }
            if (number === page) {
              return <span key={number} aria-current="page" className={BUTTON_ACTIVE}>{number}</span>;
            }
            return (
              <Link key={number} href={pageHref(basePath, number, query)} className={BUTTON_IDLE}>
                {number}
              </Link>
            );
          })}

          {page < totalPages ? (
            <Link href={pageHref(basePath, page + 1, query)} className={BUTTON_IDLE} rel="next">
              ถัดไป <ChevronRight size={16} />
            </Link>
          ) : (
            <span aria-disabled="true" className={BUTTON_DISABLED}>ถัดไป <ChevronRight size={16} /></span>
          )}
        </div>
      )}
    </nav>
  );
}
