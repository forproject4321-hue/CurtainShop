// ชิ้นส่วนกลางของหน้ารายการแบบตาราง (ใบเสนอราคา, ใบประเมินราคา, หน้าอื่นที่จะทำต่อ)
//   หน้าตาเดียวกันทุกหน้า: กล่องขาวมีเงา + แท็บเม็ดยา + ป้ายไม่มีขอบ + หัวคอลัมน์กดเรียงได้
//   แต่ละหน้าคิดลิงก์ (href) เอง แล้วส่งเข้ามา ชิ้นส่วนพวกนี้แค่วาดหน้าตา ไม่รู้เรื่อง URL ของหน้าไหน
//   โครงหน้า:
//     <ListCard>
//       <ListHeader> <FilterPills /> </ListHeader>
//       <ListEmpty> (ไม่มีรายการ)
//       <ListTable> (iPad แนวนอน + คอม)   <MobileList> (มือถือ + iPad แนวตั้ง)
//       <ListFooter> <Pagination /> </ListFooter>
//     </ListCard>
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react";

// ============================================================
// บล็อก 1: ลิงก์หน้ารายการ
// ============================================================

// ต่อ URL จาก path + ค่าใน query · ค่าว่าง/undefined ไม่ใส่ (ลิงก์สั้น ตรงกับลิงก์จากเมนู)
//   ("/admin/quotations", { tab: "waiting", q: "สมชาย" }) → "/admin/quotations?tab=waiting&q=สมชาย"
//   ("/admin/quotations", { tab: undefined, q: "" })     → "/admin/quotations"
export function listHref(basePath: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  if (params.size === 0) return basePath;
  return `${basePath}?${params.toString()}`;
}

// ============================================================
// บล็อก 2: กล่อง หัวกล่อง ท้ายกล่อง แท็บกรอง
// ============================================================

// กล่องขาวมีเงาครอบทั้งรายการ (พื้นเทาของหน้ามาจาก <main> ใน app/admin/layout.tsx)
export function ListCard({ children }: { children: React.ReactNode }) {
  return <div className="bg-card rounded-2xl shadow-card">{children}</div>;
}

// ข้อความตอนไม่มีรายการ เช่น "ไม่มีใบเสนอราคาในหมวดนี้"
export function ListEmpty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 sm:px-6 py-12 text-center text-base text-muted-foreground">{children}</p>;
}

// ท้ายกล่อง (ใส่ปุ่มเปลี่ยนหน้า) · มือถือขอบแคบกว่า
export function ListFooter({ children }: { children: React.ReactNode }) {
  return <div className="px-4 pb-5 sm:px-6 sm:pb-6">{children}</div>;
}

// หัวกล่อง: ชื่อหน้า + บรรทัดสรุป (ซ้าย) · แท็บ (children) · ปุ่มคำสั่งหลัก (action ขวา)
//   จอแคบตัดบรรทัดเอง: ชื่อหน้า → แท็บ → ปุ่ม (มือถือปุ่มเต็มความกว้าง)
export function ListHeader({ title, sub, action, children }: {
  title: string;
  sub?: string;
  action?: React.ReactNode;   // เช่น <ButtonLink> ทำใบใหม่ · ไม่มีก็ได้
  children?: React.ReactNode; // แท็บกรอง (FilterPills)
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
      <div>
        <h2 className="text-xl font-bold font-serif">{title}</h2>
        {sub && <p className="text-sm text-muted-foreground tabular-nums">{sub}</p>}
      </div>
      {children}
      {action && <div className="w-full sm:ml-auto sm:w-auto [&>a]:w-full">{action}</div>}
    </div>
  );
}

// แท็บกรองแบบเม็ดยา · แต่ละแท็บมีลิงก์ของตัวเอง (หน้าคิดให้ จะได้เก็บคำค้น/วิธีเรียงไว้ได้)
export function FilterPills({ tabs, active }: {
  tabs: { key: string; label: string; count: number; href: string }[];
  active: string; // key ของแท็บที่เลือกอยู่
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((tab) => {
        let style = "bg-card text-muted-foreground border-soft-line hover:bg-row-hover hover:text-foreground";
        if (tab.key === active) style = "bg-primary text-primary-foreground border-primary";
        return (
          <Link key={tab.key} href={tab.href} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${style}`}>
            {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
          </Link>
        );
      })}
    </div>
  );
}

// ============================================================
// บล็อก 3: ตาราง (iPad แนวนอน + คอม) และรายการการ์ด (มือถือ + iPad แนวตั้ง)
// ============================================================

// กล่องตาราง (จอกว้าง 1024px ขึ้นไป = iPad แนวนอน + คอม) · จอแคบกว่านี้ซ่อน ใช้ MobileList แทน
//   iPad แนวตั้ง (768px) ตารางล้นกล่อง คอลัมน์ท้ายถูกตัด (เทส e2e เช็กไว้) → ใช้การ์ดแทน
//   หน้าตาของแต่ละช่อง (ระยะ, ชิดซ้าย/ขวา) เขียนที่ <th>/<td> ในหน้านั้นเอง แก้ช่องไหนก็แก้ตรงนั้น
//     หัวตาราง: <tr className="border-b border-soft-line text-left text-sm text-muted-foreground"> · <th className="py-3 pr-4 font-medium">
//     ช่อง:     <td className="py-5 pr-4">
//   เส้นแบ่งแถว + สีตอนชี้เมาส์ อยู่ที่ ClickableRow
export function ListTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="hidden lg:block overflow-x-auto px-6">
      <table className="w-full text-base">{children}</table>
    </div>
  );
}

// กล่องรายการการ์ด (มือถือ + iPad แนวตั้ง) · จอ 1024px ขึ้นไปซ่อน (ใช้ ListTable)
//   การ์ดแต่ละใบใส่เส้นแบ่งเอง: className="border-b border-soft-line py-4 last:border-0"
export function MobileList({ children }: { children: React.ReactNode }) {
  return <div className="lg:hidden px-4">{children}</div>;
}

// หัวคอลัมน์ที่กดเรียงได้ · direction = คอลัมน์นี้เรียงอยู่ทางไหน (null = ไม่ได้เรียงด้วยคอลัมน์นี้)
//   href = ลิงก์ที่กดแล้วได้ (หน้าคิดให้ว่ากดแล้วสลับเป็นทางไหน)
//   ลูกศร: ↓ มาก→น้อย · ↑ น้อย→มาก · ⇅ จางๆ = ยังไม่ได้เรียง
export function SortHeader({ label, href, direction }: {
  label: string;
  href: string;
  direction: "down" | "up" | null;
}) {
  let icon = <ArrowUpDown size={16} className="opacity-40" />;
  if (direction === "down") icon = <ArrowDown size={16} />;
  if (direction === "up") icon = <ArrowUp size={16} />;
  return (
    <Link href={href} className={`inline-flex items-center gap-1 hover:text-foreground ${direction ? "text-foreground" : ""}`}>
      {label} {icon}
    </Link>
  );
}

// ปุ่มลูกศร › ท้ายแถว = เปิดหน้ารายละเอียด (คนใช้คีย์บอร์ด Tab มากดได้)
export function RowChevron({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="ดูรายละเอียด"
      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <ChevronRight size={18} />
    </Link>
  );
}

// ============================================================
// บล็อก 4: ป้าย
// ============================================================

// ป้ายสีไม่มีขอบ (มีพื้นสีแล้วไม่ต้องมีขอบ) · Badge ใน ui.tsx ยังมีขอบ ใช้กับหน้าที่ยังไม่ได้ปรับ
const PILL_COLORS = {
  amber: "bg-amber-50 text-amber-700",
  blue: "bg-blue-50 text-blue-700",
  emerald: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-700",
  gray: "bg-muted text-muted-foreground",
  purple: "bg-purple-50 text-purple-700", // สีครบเท่า BADGE_COLORS ใน ui.tsx → ใช้สีจาก JOB_STATUS กับ Pill ได้เลย
};

export function Pill({ color, children }: { color: keyof typeof PILL_COLORS; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${PILL_COLORS[color]}`}>
      {children}
    </span>
  );
}

// ป้ายจำนวนวันที่รอ: นานขึ้น = สีเข้มขึ้น ให้แอดมินเห็นว่าควรรีบ
//   แต่ละหน้าตั้งเกณฑ์เอง (warnDays = เริ่มเหลือง, lateDays = เริ่มแดง)
//   (3, 7, 14) → "3 วัน" ขาว · (8, 7, 14) → "8 วัน" เหลือง · (15, 7, 14) → "15 วัน" แดง · (0, ...) → "วันนี้"
export function WaitingDays({ days, warnDays, lateDays }: { days: number; warnDays: number; lateDays: number }) {
  // สีขาวต้องมีขอบ ไม่งั้นกลืนกับพื้น · มีสีแล้วไม่ต้องมีขอบ
  let style = "border border-soft-line bg-card text-muted-foreground";
  if (days >= lateDays) style = "bg-red-50 text-red-700";
  else if (days >= warnDays) style = "bg-amber-50 text-amber-700";

  let text = `${days} วัน`;
  if (days <= 0) text = "วันนี้";
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${style}`}>{text}</span>;
}

// จำนวนวันเต็มตั้งแต่วันที่สร้างถึงตอนนี้
//   สร้าง 1 ธ.ค. 10:00, ตอนนี้ 3 ธ.ค. 09:00 → 1 (ยังไม่ครบ 2 วันเต็ม)
export function daysSince(createdAt: Date, now: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_DAY);
}
