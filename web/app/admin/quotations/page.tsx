import Link from "next/link";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { baht, ButtonLink, thDate } from "@/components/admin/ui";
import { Pagination } from "@/components/admin/Pagination";
import { ClickableRow } from "@/components/admin/ClickableRow";
import {
  daysSince, FilterPills, ListCard, ListEmpty, ListFooter, ListHeader, listHref, ListTable, MobileList,
  Pill, RowChevron, SortHeader, WaitingDays,
} from "@/components/admin/list-ui";
import { PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { verifySession } from "@/lib/admin-auth";

const TABS = ["all", "change", "waiting", "to_contract", "contracted", "rejected"] as const;

// วิธีเรียงตาราง (?sort=) · ตัวแรก = ค่าเริ่มต้น ไม่ต้องมีใน URL
//   default = ยังไม่ได้เลือกเรียง (แถวเรียงใหม่สุดก่อน แต่หัวคอลัมน์ทุกอันเป็น ⇅ จางๆ ไม่มีอันไหนดูเหมือนถูกกด)
//   newest = ใหม่สุดก่อน · oldest = เก่าสุดก่อน (แท็บรอลูกค้ายืนยัน = รอนานสุดขึ้นก่อน)
//   amount_high = ยอดมากสุดก่อน · amount_low = ยอดน้อยสุดก่อน
const SORTS = ["default", "newest", "oldest", "amount_high", "amount_low"] as const;
type Sort = (typeof SORTS)[number];

// ป้าย "รอมาแล้ว" เปลี่ยนสีเมื่อรอลูกค้านานเกินนี้ (วัน)
// TODO: ถามร้านว่ารอกี่วันถึงควรทักลูกค้า (ตอนนี้ตั้งเอง: 7 วันเหลือง, 14 วันแดง · ใบเสนอราคามีอายุ 30 วัน)
const WAIT_WARN_DAYS = 7;
const WAIT_LATE_DAYS = 14;

// ขนาดตัวหนังสือ: ข้อมูลในตาราง 16px, ตัวรอง (หัวตาราง ป้าย มัดจำ) 14px ให้คนสูงอายุอ่านสบาย
// ชิ้นส่วนหน้าตา (แท็บ ป้าย หัวคอลัมน์) อยู่ใน components/admin/list-ui.tsx ใช้ร่วมกับหน้าใบประเมินราคา

export default async function Quotations({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string; sort?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login (กันซ้ำเผื่อ proxy พลาด)
  const { tab: tabParam, page: pageParam, q: searchParam, sort: sortParam } = await searchParams;
  // คำค้นจากช่องค้นหาบนแถบด้านบน (TopBar.tsx) เช่น ?q=สมชาย · ไม่มี = ""
  const search = (searchParam ?? "").trim();
  const tab = TABS.find((t) => t === tabParam) ?? "all";
  const sort: Sort = SORTS.find((option) => option === sortParam) ?? "default";

  // ใบเสนอราคาทั้งหมด ใหม่สุดก่อน + ชื่อแอดมินที่ทำ
  const quotations = await prisma.quotation.findMany({
    orderBy: { created_at: "desc" },
    include: { admin: { select: { full_name: true } }, contract: { select: { contract_id: true } } },
  });

  // แปลงให้แบน หยิบช่องใน details ออกมา เช่น { details: { customer: { name: "บริษัท หมี" } } } → { customer: "บริษัท หมี" }
  const rows = [];
  for (const q of quotations) {
    const details = q.details as QuotationDetails;
    rows.push({
      quotation_id: q.quotation_id,
      flowaccount_serial: q.flowaccount_serial,
      created_at: q.created_at,
      status: q.status,
      has_contract: q.contract !== null, // ส่งใบสัญญาแล้วหรือยัง (ใช้แยกแท็บของใบที่อนุมัติแล้ว)
      total_amount: Number(q.total_amount),     // Decimal → number
      deposit_amount: Number(q.deposit_amount),
      customer: details.customer?.name ?? "",
      project_name: details.project_name ?? null,
      admin_name: q.admin.full_name,
    });
  }

  // ใบที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกใบ) · ตัวเลขในแท็บนับจากใบที่ค้นเจอ
  const found = rows.filter((q) => matchesSearch(q, search));

  // แต่ละแท็บดูจาก status อย่างเดียว
  const change = found.filter((q) => q.status === "changes_requested");
  const waiting = found.filter((q) => q.status === "pending");
  // อนุมัติแล้ว แยกตามว่าส่งใบสัญญาหรือยัง (ไม่ใช่สถานะใหม่ ดูจากตาราง contract)
  const toContract = found.filter((q) => q.status === "accepted" && !q.has_contract);
  const contracted = found.filter((q) => q.status === "accepted" && q.has_contract);
  const rejected = found.filter((q) => q.status === "rejected");
  const tabRows = sortRows({ all: found, change, waiting, to_contract: toContract, contracted, rejected }[tab], sort);
  const now = new Date(); // ใช้นับวันที่รอลูกค้า (ทุกแถวใช้เวลาเดียวกัน)
  // แท็บอนุมัติแล้ว (รอส่ง/ส่งใบสัญญาแล้ว) / ไม่อนุมัติ ไม่มีใบไหนรอลูกค้าแล้ว → ซ่อนคอลัมน์ "รอมาแล้ว"
  const showWaiting = tab === "all" || tab === "change" || tab === "waiting";

  // แบ่งหน้า (แบบตาราง แถวเตี้ย 20 ใบต่อหน้า)
  //   ตัดจากรายการที่ดึงมาแล้ว ไม่ใช้ skip/take ใน DB: แท็บ "รอแก้ไข" ดูจาก details (JSON) ต้องดึงทั้งหมดมานับอยู่แล้ว
  const range = pageRange(tabRows.length, parsePage(pageParam), PAGE_SIZE);
  const list = tabRows.slice(range.skip, range.skip + range.take);
  const total = rows.reduce((s, q) => s + Number(q.total_amount), 0);

  return (
    <ListCard>
      <ListHeader
        title="ใบเสนอราคา"
        sub={`ทั้งหมด ${rows.length} ใบ · มูลค่ารวม ${baht(total)}`}
        action={<ButtonLink href="/admin/estimates"><Plus size={18} /> ทำจากใบประเมินราคา</ButtonLink>}
      >
        {/* เปลี่ยนแท็บ: เก็บคำค้นกับวิธีเรียงไว้ */}
        <FilterPills
          active={tab}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length, href: quotationsHref("all", search, sort) },
            { key: "change", label: "รอแก้ไข", count: change.length, href: quotationsHref("change", search, sort) },
            { key: "waiting", label: "รอลูกค้าอนุมัติ", count: waiting.length, href: quotationsHref("waiting", search, sort) },
            { key: "to_contract", label: "อนุมัติแล้ว รอส่งใบสัญญา", count: toContract.length, href: quotationsHref("to_contract", search, sort) },
            { key: "contracted", label: "อนุมัติแล้ว ส่งใบสัญญาแล้ว", count: contracted.length, href: quotationsHref("contracted", search, sort) },
            { key: "rejected", label: "ลูกค้าไม่อนุมัติ", count: rejected.length, href: quotationsHref("rejected", search, sort) },
          ]}
        />
      </ListHeader>

      {!list.length && (
        <ListEmpty>{search ? `ไม่พบใบเสนอราคาที่ตรงกับ "${search}"` : "ไม่มีใบเสนอราคาในหมวดนี้"}</ListEmpty>
      )}

      {/* ตาราง: iPad นอน (lg) ซ่อนผู้จัดทำ · คอม (xl) ครบทุกคอลัมน์ · มือถือ + iPad ตั้ง ใช้การ์ดด้านล่าง */}
      {list.length > 0 && (
        <ListTable>
            <thead>
              <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
                <th className="py-3 pr-4 font-medium whitespace-nowrap">เลขที่</th>
                <th className="py-3 pr-4 font-medium">ลูกค้า</th>
                <th className="py-3 pr-4 font-medium">สถานะ</th>
                <th className="py-3 pr-4 font-medium hidden xl:table-cell">ผู้จัดทำ</th>
                <th className="py-3 pr-4 font-medium hidden lg:table-cell">
                  <SortHeader label="วันที่สร้าง" {...sortLink("newest", "oldest", sort, tab, search)} />
                </th>
                <th className="py-3 pr-4 font-medium text-right">
                  <SortHeader label="รวมทั้งสิ้น" {...sortLink("amount_high", "amount_low", sort, tab, search)} />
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
                    <StatusPill status={q.status} />
                  </td>

                  {/* ผู้จัดทำ: วงกลมอักษรแรกของชื่อ แทนรูปโปรไฟล์ */}
                  <td className="py-5 pr-4 hidden xl:table-cell">
                    <span className="inline-flex items-center gap-2 whitespace-nowrap">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                        {q.admin_name.charAt(0)}
                      </span>
                      <span>{q.admin_name}</span>
                    </span>
                  </td>

                  <td className="py-5 pr-4 hidden lg:table-cell whitespace-nowrap text-muted-foreground tabular-nums">{thDate(q.created_at)}</td>

                  <td className="py-5 pr-4 text-right whitespace-nowrap">
                    <p className="tabular-nums">{baht(q.total_amount)}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(q.deposit_amount)}</p>
                  </td>

                  {/* นับวันเฉพาะใบที่รอลูกค้ายืนยัน */}
                  {showWaiting && (
                    <td className="py-5 pr-4 text-center">
                      {q.status === "pending" && <WaitingDays days={daysSince(q.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />}
                    </td>
                  )}

                  <td className="py-5 text-right">
                    <RowChevron href={`/admin/quotations/${q.quotation_id}`} />
                  </td>
                </ClickableRow>
              ))}
            </tbody>
        </ListTable>
      )}

      {/* มือถือ: หัวคอลัมน์หายไป → ย้ายปุ่มเรียงมาไว้เหนือการ์ดแทน */}
      {list.length > 0 && (
        <div className="lg:hidden mx-4 flex items-center gap-4 border-b border-soft-line pb-3 text-sm text-muted-foreground">
          <span>เรียง:</span>
          <SortHeader label="วันที่สร้าง" {...sortLink("newest", "oldest", sort, tab, search)} />
          <SortHeader label="ยอดรวม" {...sortLink("amount_high", "amount_low", sort, tab, search)} />
        </div>
      )}

      {/* มือถือ: การ์ดทีละใบ (ตาราง 8 คอลัมน์ไม่พอที่) · กดทั้งการ์ด = เปิดใบนั้น */}
      {list.length > 0 && (
        <MobileList>
          {list.map((q) => (
            <Link
              key={q.quotation_id}
              href={`/admin/quotations/${q.quotation_id}`}
              className="block border-b border-soft-line py-4 last:border-0 active:bg-row-hover"
            >
              {/* บรรทัด 1: เลขที่ + สถานะ */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">{q.flowaccount_serial ?? `#${q.quotation_id}`}</span>
                <StatusPill status={q.status} />
              </div>
              {/* บรรทัด 2: ลูกค้า + โครงการ */}
              <p className="mt-1.5 text-base font-semibold">{q.customer}</p>
              {q.project_name && <p className="text-sm text-muted-foreground">{q.project_name}</p>}
              {/* บรรทัด 3: วันที่ + รอมาแล้ว (ซ้าย) · ยอดเงิน (ขวา) */}
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
                  <span>{thDate(q.created_at)}</span>
                  {q.status === "pending" && <WaitingDays days={daysSince(q.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />}
                </div>
                <div className="text-right">
                  <p className="text-base tabular-nums">{baht(q.total_amount)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(q.deposit_amount)}</p>
                </div>
              </div>
            </Link>
          ))}
        </MobileList>
      )}

      <ListFooter>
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
          sort: sort === "default" ? undefined : sort,
        }}
      />
      </ListFooter>
    </ListCard>
  );
}

// บล็อก: ชิ้นส่วน UI ของหน้านี้

// ป้ายสถานะใบเสนอราคา (ใช้ทั้งตารางและการ์ดมือถือ)
//   "accepted" → เขียว · "changes_requested" → เหลือง (ร้านต้องแก้) · "rejected" → แดง · "pending" → ฟ้า
function StatusPill({ status }: { status: string }) {
  if (status === "accepted") return <Pill color="emerald">ลูกค้าอนุมัติแล้ว</Pill>;
  if (status === "changes_requested") return <Pill color="amber">รอแก้ไข</Pill>;
  if (status === "rejected") return <Pill color="red">ลูกค้าไม่อนุมัติ</Pill>;
  return <Pill color="blue">รอลูกค้าอนุมัติ</Pill>;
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
//   ("all", "", "default")         → "/admin/quotations"
function quotationsHref(tab: string, search: string, sort: Sort): string {
  let tabValue: string | undefined = tab;
  if (tab === "all") tabValue = undefined;
  let sortValue: string | undefined = sort;
  if (sort === "default") sortValue = undefined;
  return listHref("/admin/quotations", { tab: tabValue, q: search, sort: sortValue });
}

// ลิงก์ + ลูกศรของหัวคอลัมน์ที่กดเรียงได้ (ส่งเข้า SortHeader)
//   กดวนได้ 3 จังหวะ: มาก→น้อย (down) → น้อย→มาก (up) → กลับค่าเริ่มต้น (⇅ ทุกคอลัมน์) ทุกคอลัมน์เหมือนกัน
//   ("amount_high", "amount_low", sort="amount_low") → { href: ลิงก์ไม่มี sort, direction: "up" }
//   ("newest", "oldest", sort="default")            → { href: ...sort=newest, direction: null }
function sortLink(down: Sort, up: Sort, sort: Sort, tab: string, search: string) {
  let nextSort = down;
  if (sort === down) nextSort = up;
  if (sort === up) nextSort = "default";
  let direction: "down" | "up" | null = null;
  if (sort === down) direction = "down";
  if (sort === up) direction = "up";
  return { href: quotationsHref(tab, search, nextSort), direction };
}

// เรียงแถวตามวิธีที่เลือก (คืนรายการใหม่ ไม่แก้ของเดิม)
//   newest / default: [1 ธ.ค., 5 ธ.ค.] → [5 ธ.ค., 1 ธ.ค.] · amount_high: [฿900, ฿5,000] → [฿5,000, ฿900]
function sortRows<Row extends { created_at: Date; total_amount: number }>(rows: Row[], sort: Sort): Row[] {
  const sorted = [...rows];
  if (sort === "default" || sort === "newest") sorted.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  if (sort === "oldest") sorted.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  if (sort === "amount_high") sorted.sort((a, b) => b.total_amount - a.total_amount);
  if (sort === "amount_low") sorted.sort((a, b) => a.total_amount - b.total_amount);
  return sorted;
}
