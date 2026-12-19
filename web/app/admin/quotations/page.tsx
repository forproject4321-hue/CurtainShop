import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { baht, ButtonLink, thDate } from "@/components/admin/ui";
import { Pagination } from "@/components/admin/Pagination";
import { ClickableRow } from "@/components/admin/ClickableRow";
import { PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { verifySession } from "@/lib/admin-auth";
import { CARD_SHADOW, PAGE_BACKGROUND, SOFT_LINE } from "@/components/admin/soft-theme";

const TABS = ["all", "change", "waiting", "confirmed"] as const;

// วิธีเรียงตาราง (?sort=) · ตัวแรก = ค่าเริ่มต้น ไม่ต้องมีใน URL
//   newest = ใหม่สุดก่อน · oldest = เก่าสุดก่อน (แท็บรอลูกค้ายืนยัน = รอนานสุดขึ้นก่อน)
//   amount_high = ยอดมากสุดก่อน · amount_low = ยอดน้อยสุดก่อน
const SORTS = ["newest", "oldest", "amount_high", "amount_low"] as const;
type Sort = (typeof SORTS)[number];

// ป้าย "รอมาแล้ว" เปลี่ยนสีเมื่อรอลูกค้านานเกินนี้ (วัน)
// TODO: ถามร้านว่ารอกี่วันถึงควรทักลูกค้า (ตอนนี้ตั้งเอง: 7 วันเหลือง, 14 วันแดง · ใบเสนอราคามีอายุ 30 วัน)
const WAIT_WARN_DAYS = 7;
const WAIT_LATE_DAYS = 14;

// ขนาดตัวหนังสือ: ข้อมูลในตาราง 16px, ตัวรอง (หัวตาราง ป้าย มัดจำ) 14px ให้คนสูงอายุอ่านสบาย

// ป้ายสถานะ: มีพื้นสีแล้วไม่ใส่ขอบ (ไม่ใช้ Badge ใน ui.tsx เพราะ Badge มีขอบ และหน้าอื่นยังใช้แบบมีขอบอยู่)
const STATUS_PILL = "inline-block rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap";

export default async function Quotations({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string; sort?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login (กันซ้ำเผื่อ proxy พลาด)
  const { tab: tabParam, page: pageParam, q: searchParam, sort: sortParam } = await searchParams;
  // คำค้นจากช่องค้นหาบนแถบด้านบน (TopBar.tsx) เช่น ?q=สมชาย · ไม่มี = ""
  const search = (searchParam ?? "").trim();
  const tab = TABS.find((t) => t === tabParam) ?? "all";
  const sort: Sort = SORTS.find((option) => option === sortParam) ?? "newest";

  // ใบเสนอราคาทั้งหมด ใหม่สุดก่อน + ชื่อแอดมินที่ทำ
  const quotations = await prisma.quotation.findMany({
    orderBy: { created_at: "desc" },
    include: { admin: { select: { full_name: true } } },
  });

  // แปลงให้แบน หยิบช่องใน details ออกมา เช่น { details: { customer: { name: "บริษัท หมี" } } } → { customer: "บริษัท หมี" }
  const rows = [];
  for (const q of quotations) {
    const details = q.details as QuotationDetails;
    rows.push({
      quotation_id: q.quotation_id,
      flowaccount_serial: q.flowaccount_serial,
      created_at: q.created_at,
      confirmed_at: q.confirmed_at,
      total_amount: Number(q.total_amount),     // Decimal → number
      deposit_amount: Number(q.deposit_amount),
      customer: details.customer?.name ?? "",
      project_name: details.project_name ?? null,
      // ลูกค้าแจ้งแก้ไขค้างอยู่ (ยังไม่ยืนยัน + มี change_request) · แอดมินแก้เสร็จ PUT ล้างเป็น null
      change_requested: q.confirmed_at === null && Boolean(details.change_request),
      admin_name: q.admin.full_name,
    });
  }

  // ใบที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกใบ) · ตัวเลขในแท็บนับจากใบที่ค้นเจอ
  const found = rows.filter((q) => matchesSearch(q, search));

  // รอแก้ไข = ลูกค้าแจ้งแก้มา รอแอดมินแก้ · รอลูกค้ายืนยัน = ไม่มีเรื่องค้างฝั่งร้าน รอลูกค้ากดยืนยัน
  const change = found.filter((q) => q.change_requested);
  const waiting = found.filter((q) => !q.confirmed_at && !q.change_requested);
  const confirmed = found.filter((q) => q.confirmed_at);
  const tabRows = sortRows({ all: found, change, waiting, confirmed }[tab], sort);
  const now = new Date(); // ใช้นับวันที่รอลูกค้า (ทุกแถวใช้เวลาเดียวกัน)
  // แท็บ "ลูกค้ายืนยันแล้ว" ไม่มีใบไหนรอแล้ว → ซ่อนคอลัมน์ "รอมาแล้ว" ทั้งคอลัมน์
  const showWaiting = tab !== "confirmed";

  // แบ่งหน้า (แบบตาราง แถวเตี้ย 20 ใบต่อหน้า)
  //   ตัดจากรายการที่ดึงมาแล้ว ไม่ใช้ skip/take ใน DB: แท็บ "รอแก้ไข" ดูจาก details (JSON) ต้องดึงทั้งหมดมานับอยู่แล้ว
  const range = pageRange(tabRows.length, parsePage(pageParam), PAGE_SIZE);
  const list = tabRows.slice(range.skip, range.skip + range.take);
  const total = rows.reduce((s, q) => s + Number(q.total_amount), 0);

  return (
    // พื้นเทาเต็มพื้นที่เนื้อหา: -m-6 หักล้าง padding ของ <main> ใน layout ให้สีพื้นชนขอบ
    //   มือถือ: ขอบรอบกล่องแคบลง (12px) ให้เนื้อหาได้ที่มากขึ้น
    <div className={`-m-6 min-h-[calc(100%+3rem)] p-3 sm:p-6 ${PAGE_BACKGROUND}`}>
    <div className={`bg-card rounded-2xl ${CARD_SHADOW}`}>
      {/* หัวการ์ด: ชื่อหน้า + แท็บกรอง (ซ้าย) · ปุ่มทำใบใหม่ (ขวา)
          จอแคบ: ตัดบรรทัดเอง ชื่อหน้า → แท็บ → ปุ่ม (มือถือปุ่มเต็มความกว้าง) */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
        <div>
          <h2 className="text-xl font-bold font-serif">ใบเสนอราคา</h2>
          <p className="text-sm text-muted-foreground tabular-nums">ทั้งหมด {rows.length} ใบ · มูลค่ารวม {baht(total)}</p>
        </div>
        <FilterPills
          active={tab}
          search={search}
          sort={sort}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length },
            { key: "change", label: "รอแก้ไข", count: change.length },
            { key: "waiting", label: "รอลูกค้ายืนยัน", count: waiting.length },
            { key: "confirmed", label: "ลูกค้ายืนยันแล้ว", count: confirmed.length },
          ]}
        />
        <div className="w-full sm:ml-auto sm:w-auto [&>a]:w-full">
          <ButtonLink href="/admin/estimates"><Plus size={18} /> ทำจากใบประเมินราคา</ButtonLink>
        </div>
      </div>

      {!list.length && <p className="px-4 sm:px-6 py-12 text-center text-base text-muted-foreground">
          {search ? `ไม่พบใบเสนอราคาที่ตรงกับ "${search}"` : "ไม่มีใบเสนอราคาในหมวดนี้"}
        </p>}

      {/* iPad + คอม: ตาราง · iPad ตั้ง (md) ซ่อนวันที่สร้าง + ผู้จัดทำ · iPad นอน (lg) โชว์วันที่ · คอม (xl) ครบทุกคอลัมน์ */}
      {list.length > 0 && (
        <div className="hidden md:block overflow-x-auto px-6">
          <table className="w-full text-base">
            <thead>
              <tr className={`border-b ${SOFT_LINE} text-left text-sm text-muted-foreground`}>
                <th className="py-3 pr-4 font-medium">เลขที่</th>
                <th className="py-3 pr-4 font-medium">ลูกค้า ({tabRows.length})</th>
                <th className="py-3 pr-4 font-medium">สถานะ</th>
                <th className="hidden xl:table-cell py-3 pr-4 font-medium">ผู้จัดทำ</th>
                <th className="hidden lg:table-cell py-3 pr-4 font-medium">
                  <SortHeader label="วันที่สร้าง" sort={sort} down="newest" up="oldest" tab={tab} search={search} />
                </th>
                <th className="py-3 pr-4 font-medium text-right">
                  <SortHeader label="รวมทั้งสิ้น" sort={sort} down="amount_high" up="amount_low" tab={tab} search={search} />
                </th>
                {showWaiting && <th className="py-3 pr-4 font-medium text-center">รอมาแล้ว</th>}
                <th className="py-3"><span className="sr-only">ดูรายละเอียด</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((q) => (
                // กดตรงไหนของแถวก็ได้ = เปิดใบนั้น
                <ClickableRow
                  key={q.quotation_id}
                  href={`/admin/quotations/${q.quotation_id}`}
                  className={`border-b ${SOFT_LINE} last:border-0 hover:bg-[#faf8f5] transition-colors`}
                >
                  {/* เลขที่: ชี้ที่แถวแล้วเปลี่ยนสี + ขีดเส้นใต้ */}
                  <td className="py-5 pr-4 whitespace-nowrap tabular-nums group-hover:text-primary group-hover:underline">
                    {q.flowaccount_serial ?? `#${q.quotation_id}`}
                  </td>

                  {/* ลูกค้า + โครงการ (ป้ายเล็กด้านบน = ชื่อโครงการ เหมือนป้าย Lot ในตัวอย่าง) */}
                  <td className="py-5 pr-4 min-w-40 max-w-64">
                    {q.project_name && (
                      <span className="inline-block mb-1 rounded-md bg-muted px-1.5 py-0.5 text-sm font-medium text-muted-foreground">
                        {q.project_name}
                      </span>
                    )}
                    <p className="font-semibold">{q.customer}</p>
                  </td>

                  <td className="py-5 pr-4">
                    <StatusPill confirmed={Boolean(q.confirmed_at)} changeRequested={q.change_requested} />
                  </td>

                  {/* ผู้จัดทำ: วงกลมอักษรแรกของชื่อ แทนรูปโปรไฟล์ */}
                  <td className="hidden xl:table-cell py-5 pr-4">
                    <span className="inline-flex items-center gap-2 whitespace-nowrap">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                        {q.admin_name.charAt(0)}
                      </span>
                      <span>{q.admin_name}</span>
                    </span>
                  </td>

                  <td className="hidden lg:table-cell py-5 pr-4 whitespace-nowrap text-muted-foreground tabular-nums">{thDate(q.created_at)}</td>

                  <td className="py-5 pr-4 text-right whitespace-nowrap">
                    <p className="tabular-nums">{baht(q.total_amount)}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(q.deposit_amount)}</p>
                  </td>

                  {/* ยืนยันแล้ว = ไม่ต้องนับวัน */}
                  {showWaiting && (
                    <td className="py-5 pr-4 text-center">
                      {!q.confirmed_at && <WaitingDays days={daysSince(q.created_at, now)} />}
                    </td>
                  )}

                  <td className="py-5 text-right">
                    {/* ลิงก์จริงของแถว: ให้คนใช้คีย์บอร์ด Tab มากดได้ */}
                    <Link
                      href={`/admin/quotations/${q.quotation_id}`}
                      aria-label="ดูรายละเอียด"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <ChevronRight size={18} />
                    </Link>
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </table>
        </div>
      )}


      {/* มือถือ: การ์ดทีละใบ (ตาราง 8 คอลัมน์ไม่พอที่) · กดทั้งการ์ด = เปิดใบนั้น */}
      {list.length > 0 && (
        <div className="md:hidden px-4">
          {/* หัวคอลัมน์หายไปบนมือถือ → ย้ายปุ่มเรียงมาไว้ตรงนี้แทน */}
          <div className={`flex items-center gap-4 border-b ${SOFT_LINE} pb-3 text-sm text-muted-foreground`}>
            <span>เรียง:</span>
            <SortHeader label="วันที่สร้าง" sort={sort} down="newest" up="oldest" tab={tab} search={search} />
            <SortHeader label="ยอดรวม" sort={sort} down="amount_high" up="amount_low" tab={tab} search={search} />
          </div>
          {list.map((q) => (
            <Link
              key={q.quotation_id}
              href={`/admin/quotations/${q.quotation_id}`}
              className={`block border-b ${SOFT_LINE} py-4 last:border-0 active:bg-[#faf8f5]`}
            >
              {/* บรรทัด 1: เลขที่ + สถานะ */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">{q.flowaccount_serial ?? `#${q.quotation_id}`}</span>
                <StatusPill confirmed={Boolean(q.confirmed_at)} changeRequested={q.change_requested} />
              </div>
              {/* บรรทัด 2: ลูกค้า + โครงการ */}
              <p className="mt-1.5 text-base font-semibold">{q.customer}</p>
              {q.project_name && <p className="text-sm text-muted-foreground">{q.project_name}</p>}
              {/* บรรทัด 3: วันที่ + รอมาแล้ว (ซ้าย) · ยอดเงิน (ขวา) */}
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
                  <span>{thDate(q.created_at)}</span>
                  {!q.confirmed_at && <WaitingDays days={daysSince(q.created_at, now)} />}
                </div>
                <div className="text-right">
                  <p className="text-base tabular-nums">{baht(q.total_amount)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(q.deposit_amount)}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
      <Pagination
        page={range.page}
        totalPages={range.totalPages}
        totalRows={tabRows.length}
        from={range.from}
        to={range.to}
        basePath="/admin/quotations"
        query={{
          tab: tab === "all" ? undefined : tab,
          q: search || undefined,
          sort: sort === "newest" ? undefined : sort,
        }}
      />
      </div>
    </div>
    </div>
  );
}

// บล็อก: ชิ้นส่วน UI ของหน้านี้

// ป้ายสถานะใบเสนอราคา (ใช้ทั้งตารางและการ์ดมือถือ)
//   ยืนยันแล้ว → เขียว · ลูกค้าแจ้งแก้ → แดง · นอกนั้น → เหลือง "รอลูกค้ายืนยัน"
function StatusPill({ confirmed, changeRequested }: { confirmed: boolean; changeRequested: boolean }) {
  if (confirmed) return <span className={`${STATUS_PILL} bg-emerald-50 text-emerald-700`}>ลูกค้ายืนยันแล้ว</span>;
  if (changeRequested) return <span className={`${STATUS_PILL} bg-red-50 text-red-700`}>ลูกค้าแจ้งแก้ไข</span>;
  return <span className={`${STATUS_PILL} bg-amber-50 text-amber-700`}>รอลูกค้ายืนยัน</span>;
}

// แท็บกรองแบบเม็ดยาเล็ก วางในแถวเดียวกับชื่อหน้า (ลิงก์ ?tab= เหมือน Tabs ใน ui.tsx แต่ตัวเล็กกว่า)
//   คำค้นกับวิธีเรียงที่ค้างอยู่ ติดไปกับลิงก์ด้วย กดเปลี่ยนแท็บแล้วไม่หาย
function FilterPills({ tabs, active, search, sort }: {
  tabs: { key: string; label: string; count: number }[];
  active: string;
  search: string;
  sort: Sort;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((t) => {
        const href = quotationsHref(t.key, search, sort);
        const style = active === t.key
          ? "bg-primary text-primary-foreground border-primary"
          : `bg-card text-muted-foreground ${SOFT_LINE} hover:bg-[#faf8f5] hover:text-foreground`;
        return (
          <Link key={t.key} href={href} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${style}`}>
            {t.label} <span className="tabular-nums opacity-70">{t.count}</span>
          </Link>
        );
      })}
    </div>
  );
}

// ป้ายจำนวนวันที่ใบเสนอราคารอลูกค้า: นานขึ้น = สีเข้มขึ้น ให้แอดมินเห็นว่าควรทักลูกค้า
//   3 → "3 วัน" (ขาว) · 8 → "8 วัน" (เหลือง) · 15 → "15 วัน" (แดง)
function WaitingDays({ days }: { days: number }) {
  // สีขาวต้องมีขอบ ไม่งั้นกลืนกับพื้น · มีสีแล้วไม่ต้องมีขอบ
  let style = `border ${SOFT_LINE} bg-card text-muted-foreground`;
  if (days >= WAIT_LATE_DAYS) style = "bg-red-50 text-red-700";
  else if (days >= WAIT_WARN_DAYS) style = "bg-amber-50 text-amber-700";
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium whitespace-nowrap ${style}`}>{days} วัน</span>;
}

// จำนวนวันเต็มตั้งแต่วันสร้างถึงตอนนี้
//   สร้าง 1 ธ.ค. 10:00, ตอนนี้ 3 ธ.ค. 09:00 → 1 (ยังไม่ครบ 2 วันเต็ม)
function daysSince(createdAt: Date, now: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_DAY);
}

// ใบนี้ตรงกับคำค้นไหม: ค้นในเลขที่ ชื่อลูกค้า ชื่อโครงการ (ไม่สนตัวพิมพ์เล็ก/ใหญ่)
//   ("QT2026", { flowaccount_serial: "QT20261200001", ... }) → true
//   ("สมชาย", { customer: "คุณสมชาย ใจดี", ... })          → true
//   ("", ...)                                              → true (ไม่ได้ค้น = ทุกใบผ่าน)
function matchesSearch(
  row: { quotation_id: number; flowaccount_serial: string | null; customer: string; project_name: string | null },
  search: string,
): boolean {
  if (search === "") return true;
  const keyword = search.toLowerCase();
  const serial = row.flowaccount_serial ?? `#${row.quotation_id}`;
  const fields = [serial, row.customer, row.project_name ?? ""];
  return fields.some((field) => field.toLowerCase().includes(keyword));
}

// บล็อก: เรียงตาราง

// ลิงก์หน้ารายการ พร้อมแท็บ คำค้น วิธีเรียง (ค่าเริ่มต้นไม่ใส่ใน URL ให้ลิงก์สั้น · เปลี่ยนอะไรแล้วกลับหน้า 1)
//   ("waiting", "สมชาย", "oldest") → "/admin/quotations?tab=waiting&q=สมชาย&sort=oldest"
//   ("all", "", "newest")          → "/admin/quotations"
function quotationsHref(tab: string, search: string, sort: Sort): string {
  const params = new URLSearchParams();
  if (tab !== "all") params.set("tab", tab);
  if (search) params.set("q", search);
  if (sort !== "newest") params.set("sort", sort);
  if (params.size === 0) return "/admin/quotations";
  return `/admin/quotations?${params.toString()}`;
}

// หัวคอลัมน์ที่กดเรียงได้: กดครั้งแรก = มาก→น้อย (down) · กดซ้ำ = สลับเป็นน้อย→มาก (up)
//   ลูกศรบอกว่าเรียงอยู่ทางไหน · คอลัมน์ที่ไม่ได้เรียงอยู่ = ลูกศรสองทางจางๆ
function SortHeader({ label, sort, down, up, tab, search }: {
  label: string;
  sort: Sort;       // วิธีเรียงตอนนี้
  down: Sort;       // วิธีเรียงมาก→น้อยของคอลัมน์นี้ เช่น "newest"
  up: Sort;         // วิธีเรียงน้อย→มากของคอลัมน์นี้ เช่น "oldest"
  tab: string;
  search: string;
}) {
  let nextSort = down;
  if (sort === down) nextSort = up;

  let icon = <ArrowUpDown size={16} className="opacity-40" />;
  if (sort === down) icon = <ArrowDown size={16} />;
  if (sort === up) icon = <ArrowUp size={16} />;

  const isActive = sort === down || sort === up;
  return (
    <Link
      href={quotationsHref(tab, search, nextSort)}
      className={`inline-flex items-center gap-1 hover:text-foreground ${isActive ? "text-foreground" : ""}`}
    >
      {label} {icon}
    </Link>
  );
}

// เรียงแถวตามวิธีที่เลือก (คืนรายการใหม่ ไม่แก้ของเดิม)
//   newest: [1 ธ.ค., 5 ธ.ค.] → [5 ธ.ค., 1 ธ.ค.] · amount_high: [฿900, ฿5,000] → [฿5,000, ฿900]
function sortRows<Row extends { created_at: Date; total_amount: number }>(rows: Row[], sort: Sort): Row[] {
  const sorted = [...rows];
  if (sort === "newest") sorted.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  if (sort === "oldest") sorted.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  if (sort === "amount_high") sorted.sort((a, b) => b.total_amount - a.total_amount);
  if (sort === "amount_low") sorted.sort((a, b) => a.total_amount - b.total_amount);
  return sorted;
}
