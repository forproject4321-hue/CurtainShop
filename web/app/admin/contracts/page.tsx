// รายการใบสัญญาซื้อขาย (หน้าตาเดียวกับหน้าใบเสนอราคา)
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { baht, thDate } from "@/components/admin/ui";
import { Pagination } from "@/components/admin/Pagination";
import { ClickableRow } from "@/components/admin/ClickableRow";
import { ContractStatusPill } from "@/components/admin/ContractStatusPill";
import {
  daysSince, FilterPills, ListCard, ListEmpty, ListFooter, ListHeader, listHref, ListTable, MobileList,
  RowChevron, WaitingDays,
} from "@/components/admin/list-ui";
import { PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { verifySession } from "@/lib/admin-auth";

// บล็อก 1: ค่าคงที่

const TABS = ["all", "pending", "signed", "accepted"] as const;

// ป้าย "รอมาแล้ว" เปลี่ยนสีเมื่อรอลูกค้าเซ็นนานเกินนี้ (วัน)
// TODO: ถามร้านว่ารอลูกค้าเซ็นกี่วันถึงควรทัก (ตอนนี้ใช้เท่าหน้าใบเสนอราคา: 7 วันเหลือง, 14 วันแดง)
const WAIT_WARN_DAYS = 7;
const WAIT_LATE_DAYS = 14;

// บล็อก 2: หน้ารายการ

export default async function Contracts({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login
  const { tab: tabParam, page: pageParam, q: searchParam } = await searchParams;
  const search = (searchParam ?? "").trim();
  const tab = TABS.find((t) => t === tabParam) ?? "all";

  // ใบสัญญาทั้งหมด ใหม่สุดก่อน + ใบเสนอราคาที่ผูกอยู่ (เอาชื่อลูกค้า เลขที่ ยอดเงิน)
  const contracts = await prisma.contract.findMany({
    orderBy: { created_at: "desc" },
    include: { quotation: { select: { flowaccount_serial: true, total_amount: true, details: true } } },
  });

  // แปลงให้แบน เช่น { quotation: { details: { customer: { name: "บริษัท หมี" } } } } → { customer: "บริษัท หมี" }
  const rows = [];
  for (const c of contracts) {
    const details = c.quotation.details as QuotationDetails;
    rows.push({
      contract_id: c.contract_id,
      quotation_id: c.quotation_id,
      quotation_serial: c.quotation.flowaccount_serial,
      created_at: c.created_at,
      signed_at: c.signed_at,
      status: c.status,
      total_amount: Number(c.quotation.total_amount), // Decimal → number
      customer: details.customer?.name ?? "",
      project_name: details.project_name ?? null,
    });
  }

  // ใบที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกใบ) · ตัวเลขในแท็บนับจากใบที่ค้นเจอ
  const found = rows.filter((c) => matchesSearch(c, search));

  // แต่ละแท็บดูจาก status อย่างเดียว
  const pending = found.filter((c) => c.status === "pending");
  const signed = found.filter((c) => c.status === "signed");
  const accepted = found.filter((c) => c.status === "accepted");
  const tabRows = { all: found, pending, signed, accepted }[tab];
  const now = new Date(); // ใช้นับวันที่รอลูกค้า (ทุกแถวใช้เวลาเดียวกัน)
  // นับวันรอเฉพาะใบที่รอลูกค้าเซ็น → แท็บอื่นซ่อนคอลัมน์ "รอมาแล้ว"
  const showWaiting = tab === "all" || tab === "pending";

  const range = pageRange(tabRows.length, parsePage(pageParam), PAGE_SIZE);
  const list = tabRows.slice(range.skip, range.skip + range.take);

  return (
    <ListCard>
      <ListHeader title="ใบสัญญาซื้อขาย" sub={`ทั้งหมด ${rows.length} ใบ`}>
        {/* เปลี่ยนแท็บ: เก็บคำค้นไว้ */}
        <FilterPills
          active={tab}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length, href: contractsHref("all", search) },
            { key: "pending", label: "รอลูกค้าเซ็น", count: pending.length, href: contractsHref("pending", search) },
            { key: "signed", label: "เซ็นแล้ว รอตรวจ", count: signed.length, href: contractsHref("signed", search) },
            { key: "accepted", label: "ตรวจสอบแล้ว", count: accepted.length, href: contractsHref("accepted", search) },
          ]}
        />
      </ListHeader>

      {!list.length && (
        <ListEmpty>{search ? `ไม่พบใบสัญญาที่ตรงกับ "${search}"` : "ไม่มีใบสัญญาในหมวดนี้"}</ListEmpty>
      )}

      {/* ตาราง: iPad นอน (lg) ขึ้นไป · มือถือ + iPad ตั้ง ใช้การ์ดด้านล่าง */}
      {list.length > 0 && (
        <ListTable>
          <thead>
            <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
              <th className="py-3 pr-4 font-medium whitespace-nowrap">เลขที่</th>
              <th className="py-3 pr-4 font-medium">ลูกค้า</th>
              <th className="py-3 pr-4 font-medium">สถานะ</th>
              <th className="py-3 pr-4 font-medium hidden xl:table-cell whitespace-nowrap">ใบเสนอราคา</th>
              <th className="py-3 pr-4 font-medium hidden lg:table-cell whitespace-nowrap">วันที่สร้าง</th>
              <th className="py-3 pr-4 font-medium hidden lg:table-cell whitespace-nowrap">วันที่เซ็น</th>
              <th className="py-3 pr-4 font-medium text-right">รวมทั้งสิ้น</th>
              {showWaiting && <th className="py-3 pr-4 font-medium text-center">รอมาแล้ว</th>}
              <th className="py-3"><span className="sr-only">ดูรายละเอียด</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              // กดตรงไหนของแถวก็ได้ = เปิดใบนั้น
              <ClickableRow key={c.contract_id} href={`/admin/contracts/${c.contract_id}`}>
                <td className="py-5 pr-4 whitespace-nowrap tabular-nums group-hover:text-primary group-hover:underline">#{c.contract_id}</td>

                {/* ลูกค้า + โครงการ (ป้ายเล็กด้านบน = ชื่อโครงการ) */}
                <td className="py-5 pr-4 min-w-40 max-w-64">
                  {c.project_name && (
                    <span className="inline-block mb-1 rounded-md bg-muted px-1.5 py-0.5 text-sm font-medium text-muted-foreground">
                      {c.project_name}
                    </span>
                  )}
                  <p className="font-semibold">{c.customer}</p>
                </td>

                <td className="py-5 pr-4"><ContractStatusPill status={c.status} /></td>

                <td className="py-5 pr-4 hidden xl:table-cell whitespace-nowrap text-muted-foreground tabular-nums">
                  {c.quotation_serial ?? `#${c.quotation_id}`}
                </td>

                <td className="py-5 pr-4 hidden lg:table-cell whitespace-nowrap text-muted-foreground tabular-nums">{thDate(c.created_at)}</td>
                {/* ยังไม่เซ็น = ขีด */}
                <td className="py-5 pr-4 hidden lg:table-cell whitespace-nowrap text-muted-foreground tabular-nums">
                  {c.signed_at ? thDate(c.signed_at) : "–"}
                </td>

                <td className="py-5 pr-4 text-right whitespace-nowrap tabular-nums">{baht(c.total_amount)}</td>

                {showWaiting && (
                  <td className="py-5 pr-4 text-center">
                    {c.status === "pending" && <WaitingDays days={daysSince(c.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />}
                  </td>
                )}

                <td className="py-5 text-right">
                  <RowChevron href={`/admin/contracts/${c.contract_id}`} />
                </td>
              </ClickableRow>
            ))}
          </tbody>
        </ListTable>
      )}

      {/* มือถือ: การ์ดทีละใบ · กดทั้งการ์ด = เปิดใบนั้น */}
      {list.length > 0 && (
        <MobileList>
          {list.map((c) => (
            <Link
              key={c.contract_id}
              href={`/admin/contracts/${c.contract_id}`}
              className="block border-b border-soft-line py-4 last:border-0 active:bg-row-hover"
            >
              {/* บรรทัด 1: เลขที่ + สถานะ */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">
                  #{c.contract_id} · {c.quotation_serial ?? `#${c.quotation_id}`}
                </span>
                <ContractStatusPill status={c.status} />
              </div>
              {/* บรรทัด 2: ลูกค้า + โครงการ */}
              <p className="mt-1.5 text-base font-semibold">{c.customer}</p>
              {c.project_name && <p className="text-sm text-muted-foreground">{c.project_name}</p>}
              {/* บรรทัด 3: วันที่ + รอมาแล้ว (ซ้าย) · ยอดเงิน (ขวา) */}
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
                  <span>{thDate(c.created_at)}</span>
                  {c.signed_at && <span>· เซ็น {thDate(c.signed_at)}</span>}
                  {c.status === "pending" && <WaitingDays days={daysSince(c.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />}
                </div>
                <p className="text-base tabular-nums">{baht(c.total_amount)}</p>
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
          basePath="/admin/contracts"
          query={{ tab: tab === "all" ? undefined : tab, q: search || undefined }}
        />
      </ListFooter>
    </ListCard>
  );
}

// บล็อก 3: ชิ้นส่วนของหน้านี้

// ใบนี้ตรงกับคำค้นไหม: ค้นในเลขที่สัญญา เลขที่ใบเสนอราคา ชื่อลูกค้า ชื่อโครงการ (ไม่สนตัวพิมพ์เล็ก/ใหญ่)
//   ("QT2026", { quotation_serial: "QT20261200001", ... }) → true
//   ("#12", { contract_id: 12, ... })                     → true
//   ("", ...)                                             → true (ไม่ได้ค้น = ทุกใบผ่าน)
function matchesSearch(
  row: { contract_id: number; quotation_id: number; quotation_serial: string | null; customer: string; project_name: string | null },
  search: string,
): boolean {
  if (search === "") return true;
  const keyword = search.toLowerCase();
  const fields = [`#${row.contract_id}`, row.quotation_serial ?? `#${row.quotation_id}`, row.customer, row.project_name ?? ""];
  return fields.some((field) => field.toLowerCase().includes(keyword));
}

// ลิงก์หน้ารายการ พร้อมแท็บ + คำค้น (แท็บ all ไม่ใส่ใน URL)
//   ("signed", "สมชาย") → "/admin/contracts?tab=signed&q=สมชาย"
//   ("all", "")         → "/admin/contracts"
function contractsHref(tab: string, search: string): string {
  let tabValue: string | undefined = tab;
  if (tab === "all") tabValue = undefined;
  return listHref("/admin/contracts", { tab: tabValue, q: search });
}
