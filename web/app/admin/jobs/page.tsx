// รายการงานและสถานะงาน (แถวหน้าตาเดียวกับหน้าใบเสนอราคา)
//   งานเกิดเองตอนลูกค้าจ่ายมัดจำ (lib/payments.ts) → job.created_at = วันที่จ่ายมัดจำ
import Link from "next/link";
import { baht, JOB_STATUS, thDate } from "@/components/admin/ui";
import { ClickableRow } from "@/components/admin/ClickableRow";
import { Pagination } from "@/components/admin/Pagination";
import {
  daysSince, FilterPills, ListCard, ListEmpty, ListFooter, ListHeader, listHref, ListTable, MobileList,
  Pill, RowChevron, WaitingDays,
} from "@/components/admin/list-ui";
import { IssueBalanceInvoiceButton } from "./IssueBalanceInvoiceButton";
import { JobStatusControl } from "./JobStatusControl";
import { verifySession } from "@/lib/admin-auth";
import { PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";

// บล็อก 1: ค่าคงที่ + ข้อมูลของ 1 แถว

const TABS = ["all", "pending", "in_progress", "completed", "closed"] as const;

// ลำดับในแท็บ "ทั้งหมด" (เลขน้อยอยู่บน): งานที่ร้านยังต้องทำอยู่บน งานที่ปิดแล้วอยู่ล่างสุด
//   pending กับ in_progress เลขเท่ากัน = กดเริ่มงานแล้วแถวอยู่ที่เดิม ไม่กระโดดหนี
const STATUS_ORDER: Record<string, number> = { pending: 1, in_progress: 1, completed: 2, closed: 3 };

// ป้าย "ผ่านมาแล้ว" เปลี่ยนสีเมื่องานค้างนานเกินนี้ (วัน)
// TODO: ถามร้านว่าปกติงานควรเสร็จภายในกี่วัน (ตอนนี้ใช้เท่าหน้าใบสัญญา: 7 วันเหลือง, 14 วันแดง)
const JOB_WARN_DAYS = 7;
const JOB_LATE_DAYS = 14;

type JobRow = {
  job_id: number;
  quotation_id: number;
  serial: string;              // เลขที่ใบเสนอราคา
  customer: string;
  project_name: string;        // ไม่มี = ""
  status: string;              // pending / in_progress / completed / closed
  total_amount: number;
  deposit_amount: number;
  confirmed_at: Date | null;   // วันที่ลูกค้าอนุมัติใบเสนอราคา
  signed_at: Date | null;      // วันที่ลูกค้าเซ็นสัญญา
  created_at: Date;            // วันที่จ่ายมัดจำ (งานเริ่มนับวันจากตรงนี้)
  completed_at: Date | null;   // วันที่งานเสร็จ · ยังไม่เสร็จ = null
  balance_step: string;        // งวดคงเหลือถึงขั้นไหน: issue / waiting / receipt / done (ดู balanceStep)
};

// บล็อก 2: หน้ารายการ

export default async function Jobs({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login
  const { tab: tabParam, page: pageParam, q: searchParam } = await searchParams;
  const search = (searchParam ?? "").trim();
  const tab = TABS.find((name) => name === tabParam) ?? "all";

  // งานทั้งหมด จ่ายมัดจำก่อน = อยู่บน
  // TODO: ถามร้านว่าเลือกทำงานไหนก่อนจากอะไร (วันจ่ายมัดจำ / วันเซ็นสัญญา / วันนัดติดตั้ง) ถ้าเปลี่ยน แก้ที่ orderBy
  const jobs = await prisma.job.findMany({
    orderBy: { created_at: "asc" },
    include: {
      quotation: {
        select: {
          flowaccount_serial: true,
          total_amount: true,
          deposit_amount: true,
          confirmed_at: true,
          details: true, // ชื่อลูกค้า + ชื่อโครงการ
          contract: { select: { signed_at: true } },
          invoice: {
            where: { type: "balance" }, // ใบแจ้งหนี้งวดคงเหลือ
            select: {
              flowaccount_serial: true,
              payment: { where: { status: "paid" }, select: { receipt: { select: { receipt_id: true } } } },
            },
          },
        },
      },
    },
  });

  // แปลงให้แบน 1 งาน = 1 แถว
  const rows: JobRow[] = [];
  for (const job of jobs) {
    const details = job.quotation.details as QuotationDetails;
    rows.push({
      job_id: job.job_id,
      quotation_id: job.quotation_id,
      serial: job.quotation.flowaccount_serial ?? `#${job.quotation_id}`,
      customer: details.customer?.name ?? "",
      project_name: details.project_name ?? "",
      status: job.status,
      total_amount: Number(job.quotation.total_amount), // Decimal → number
      deposit_amount: Number(job.quotation.deposit_amount),
      confirmed_at: job.quotation.confirmed_at,
      signed_at: job.quotation.contract?.signed_at ?? null,
      created_at: job.created_at,
      completed_at: job.completed_at,
      balance_step: balanceStep(job.quotation.invoice),
    });
  }
  // เรียงตามกลุ่มสถานะ · กลุ่มเดียวกันยังเรียงตามวันจ่ายมัดจำเหมือนเดิม
  rows.sort((first, second) => STATUS_ORDER[first.status] - STATUS_ORDER[second.status]);

  // งานที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกงาน) · ตัวเลขในแท็บนับจากงานที่ค้นเจอ
  const found = rows.filter((row) => matchesSearch(row, search));
  const pending = found.filter((row) => row.status === "pending");
  const inProgress = found.filter((row) => row.status === "in_progress");
  const completed = found.filter((row) => row.status === "completed");
  const closed = found.filter((row) => row.status === "closed");
  const tabRows = { all: found, pending, in_progress: inProgress, completed, closed }[tab];
  const now = new Date(); // ใช้นับวัน (ทุกแถวใช้เวลาเดียวกัน)

  const range = pageRange(tabRows.length, parsePage(pageParam), PAGE_SIZE);
  const list = tabRows.slice(range.skip, range.skip + range.take);

  return (
    <ListCard>
      <ListHeader title="งานและสถานะงาน" sub={`ทั้งหมด ${rows.length} งาน`}>
        {/* เปลี่ยนแท็บ: เก็บคำค้นไว้ */}
        <FilterPills
          active={tab}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length, href: listHref("/admin/jobs", { q: search }) },
            { key: "pending", label: JOB_STATUS.pending[0], count: pending.length, href: listHref("/admin/jobs", { tab: "pending", q: search }) },
            { key: "in_progress", label: JOB_STATUS.in_progress[0], count: inProgress.length, href: listHref("/admin/jobs", { tab: "in_progress", q: search }) },
            { key: "completed", label: JOB_STATUS.completed[0], count: completed.length, href: listHref("/admin/jobs", { tab: "completed", q: search }) },
            { key: "closed", label: JOB_STATUS.closed[0], count: closed.length, href: listHref("/admin/jobs", { tab: "closed", q: search }) },
          ]}
        />
      </ListHeader>

      {list.length === 0 && (
        <ListEmpty>{search ? `ไม่พบงานที่ตรงกับ "${search}"` : "ไม่มีงานในหมวดนี้"}</ListEmpty>
      )}

      {/* ตาราง: iPad นอน (lg) ขึ้นไป · มือถือ + iPad ตั้ง ใช้การ์ดด้านล่าง */}
      {list.length > 0 && (
        <ListTable>
          <thead>
            <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
              <th className="py-3 pr-4 font-medium whitespace-nowrap">เลขที่</th>
              <th className="py-3 pr-4 font-medium">ลูกค้า</th>
              <th className="py-3 pr-4 font-medium">สถานะ</th>
              <th className="py-3 pr-4 font-medium whitespace-nowrap">จ่ายมัดจำ</th>
              <th className="py-3 pr-4 font-medium text-right">รวมทั้งสิ้น</th>
              <th className="py-3 pr-4 font-medium text-center whitespace-nowrap">ผ่านมาแล้ว</th>
              <th className="py-3"><span className="sr-only">ดูใบเสนอราคา</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              // กดตรงไหนของแถวก็ได้ = เปิดใบเสนอราคาของงานนี้ (ดูว่าต้องทำอะไรบ้าง)
              <ClickableRow key={row.job_id} href={`/admin/quotations/${row.quotation_id}`}>
                <td className="py-5 pr-4 whitespace-nowrap tabular-nums group-hover:text-primary group-hover:underline">{row.serial}</td>

                {/* ลูกค้า + โครงการ (ป้ายเล็กด้านบน = ชื่อโครงการ) */}
                <td className="py-5 pr-4 min-w-28 xl:min-w-40 max-w-64">
                  {row.project_name !== "" && (
                    <span className="inline-block mb-1 rounded-md bg-muted px-1.5 py-0.5 text-sm font-medium text-muted-foreground">
                      {row.project_name}
                    </span>
                  )}
                  <p className="font-semibold">{row.customer}</p>
                </td>

                <td className="py-5 pr-4"><JobStatus row={row} /></td>

                <td className="py-5 pr-4 whitespace-nowrap">
                  <p className="tabular-nums">{thDate(row.created_at)}</p>
                  {/* iPad แนวนอนที่ไม่พอ ซ่อนไว้ ให้ปุ่มท้ายแถวไม่ล้นจอ */}
                  <div className="hidden xl:block"><EarlierDates row={row} /></div>
                </td>

                <td className="py-5 pr-4 text-right whitespace-nowrap">
                  <p className="tabular-nums">{baht(row.total_amount)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(row.deposit_amount)}</p>
                </td>

                <td className="py-5 pr-4 text-center"><JobDays row={row} now={now} /></td>

                {/* ท้ายแถว: งานที่เสร็จแล้ว = ขั้นต่อไปของงวดคงเหลือ · งานอื่น = ลูกศรเปิดใบเสนอราคา */}
                <td className="py-3">
                  <div className="flex justify-end">
                    {row.status === "completed" && row.balance_step !== "done"
                      ? <BalanceStep row={row} />
                      : <RowChevron href={`/admin/quotations/${row.quotation_id}`} />}
                  </div>
                </td>
              </ClickableRow>
            ))}
          </tbody>
        </ListTable>
      )}

      {/* มือถือ + iPad ตั้ง: การ์ดทีละงาน */}
      {list.length > 0 && (
        <MobileList>
          {list.map((row) => (
            <div key={row.job_id} className="border-b border-soft-line py-4 last:border-0">
              {/* บรรทัด 1: เลขที่ + สถานะ (อยู่นอกลิงก์ เพราะสถานะเป็นปุ่ม) */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">{row.serial}</span>
                <JobStatus row={row} />
              </div>
              {/* ที่เหลือของการ์ด กดแล้วเปิดใบเสนอราคา */}
              <Link href={`/admin/quotations/${row.quotation_id}`} className="mt-1.5 block active:bg-row-hover">
                <p className="text-base font-semibold">{row.customer}</p>
                {row.project_name !== "" && <p className="text-sm text-muted-foreground">{row.project_name}</p>}
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div className="text-sm text-muted-foreground tabular-nums">
                    <EarlierDates row={row} />
                    <p>จ่ายมัดจำ {thDate(row.created_at)}</p>
                    {/* การ์ดไม่มีหัวคอลัมน์ ต้องบอกว่าเลขวันคืออะไร (งานที่เสร็จแล้วมีคำว่า "ใช้ ... วัน" อยู่แล้ว) */}
                    <p className="mt-1">
                      {isOpen(row) && <span>ผ่านมาแล้ว </span>}
                      <JobDays row={row} now={now} />
                    </p>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <p className="text-base tabular-nums">{baht(row.total_amount)}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">มัดจำ {baht(row.deposit_amount)}</p>
                  </div>
                </div>
              </Link>
              {row.status === "completed" && <div className="mt-3"><BalanceStep row={row} /></div>}
            </div>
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
          basePath="/admin/jobs"
          query={{ tab: tab === "all" ? undefined : tab, q: search || undefined }}
        />
      </ListFooter>
    </ListCard>
  );
}

// บล็อก 3: ชิ้นส่วนของหน้านี้

// งานนี้ตรงกับคำค้นไหม: ค้นในเลขที่ใบเสนอราคา ชื่อลูกค้า ชื่อโครงการ (ไม่สนตัวพิมพ์เล็กใหญ่)
//   ({ customer: "มาลี ใจดี", ... }, "มาลี") → true
//   (..., "") → true (ไม่ได้ค้น = ทุกงานผ่าน)
function matchesSearch(row: JobRow, search: string): boolean {
  const keyword = search.toLowerCase();
  if (row.serial.toLowerCase().includes(keyword)) return true;
  if (row.customer.toLowerCase().includes(keyword)) return true;
  return row.project_name.toLowerCase().includes(keyword);
}

// งานที่ร้านยังต้องทำอยู่ไหม: pending / in_progress → true · completed / closed → false
function isOpen(row: JobRow): boolean {
  return row.status === "pending" || row.status === "in_progress";
}

// สถานะงาน: ยังต้องทำ → แถบเลือกสถานะ ▾ · เสร็จแล้ว / ปิดงาน → ป้ายเฉยๆ (แอดมินเปลี่ยนต่อเองไม่ได้)
function JobStatus({ row }: { row: JobRow }) {
  if (isOpen(row)) {
    return (
      <JobStatusControl
        jobId={row.job_id}
        status={row.status}
        serial={row.serial}
        customer={row.customer}
        projectName={row.project_name}
      />
    );
  }
  const [label, color] = JOB_STATUS[row.status]; // ชื่อกับสีมาจากที่เดียวกับแดชบอร์ดและ LINE
  return <Pill color={color}>{label}</Pill>;
}

// งวดคงเหลือถึงขั้นไหนแล้ว ดูจากใบแจ้งหนี้ + การจ่ายที่สำเร็จ (ไม่เก็บเป็นสถานะใน DB)
//   ยังไม่มีใบ → "issue" · มีใบ ยังไม่จ่าย → "waiting" · จ่ายแล้ว ไม่มีใบเสร็จ → "receipt" · ครบแล้ว → "done"
//   จ่ายแล้ว แต่ใบแจ้งหนี้ไม่มีใน FlowAccount (ข้อมูลทดสอบเก่า) → "done" เพราะออกใบเสร็จต่อไม่ได้ (กฎเดียวกับหน้าใบแจ้งหนี้)
function balanceStep(balanceInvoices: {
  flowaccount_serial: string | null;
  payment: { receipt: { receipt_id: number } | null }[];
}[]): string {
  const invoice = balanceInvoices[0];
  if (!invoice) return "issue";
  const paidPayment = invoice.payment[0];
  if (!paidPayment) return "waiting";
  if (paidPayment.receipt === null && invoice.flowaccount_serial !== null) return "receipt";
  return "done";
}

// ขั้นต่อไปของงานที่เสร็จแล้ว (เก็บเงินงวดคงเหลือ)
function BalanceStep({ row }: { row: JobRow }) {
  if (row.balance_step === "issue") {
    return (
      <IssueBalanceInvoiceButton
        quotationId={row.quotation_id}
        serial={row.serial}
        customer={row.customer}
        totalText={baht(row.total_amount)}
        depositText={baht(row.deposit_amount)}
        balanceText={baht(row.total_amount - row.deposit_amount)}
      />
    );
  }
  if (row.balance_step === "waiting") return <p className="text-sm whitespace-nowrap text-muted-foreground">รอจ่ายคงเหลือ</p>;
  if (row.balance_step === "receipt") {
    return <Link href="/admin/invoices?tab=receipt" className="inline-block py-1 text-sm whitespace-nowrap text-primary underline">รอใบเสร็จคงเหลือ</Link>;
  }
  return null;
}

// วันที่ก่อนมาเป็นงาน: อนุมัติใบเสนอราคา + เซ็นสัญญา (ไม่มีวันที่ = ไม่โชว์บรรทัดนั้น)
function EarlierDates({ row }: { row: JobRow }) {
  return (
    <div className="text-sm text-muted-foreground tabular-nums">
      {row.confirmed_at !== null && <p>อนุมัติราคา {thDate(row.confirmed_at)}</p>}
      {row.signed_at !== null && <p>เซ็นสัญญา {thDate(row.signed_at)}</p>}
    </div>
  );
}

// จำนวนวันนับจากวันจ่ายมัดจำ
//   ยังไม่เสร็จ → นับถึงวันนี้ เช่น "12 วัน" (นานแล้วเปลี่ยนสี)
//   เสร็จแล้ว   → หยุดนับที่วันที่เสร็จ เช่น "ใช้ 5 วัน" · ข้อมูลเก่าที่ไม่มีวันเสร็จ → "-"
function JobDays({ row, now }: { row: JobRow; now: Date }) {
  if (isOpen(row)) {
    return <WaitingDays days={daysSince(row.created_at, now)} warnDays={JOB_WARN_DAYS} lateDays={JOB_LATE_DAYS} />;
  }

  let text = "-";
  if (row.completed_at !== null) {
    const daysUsed = daysSince(row.created_at, row.completed_at);
    text = `ใช้ ${daysUsed} วัน`;
    if (daysUsed <= 0) text = "เสร็จในวันเดียว";
  }
  return <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">{text}</span>;
}
