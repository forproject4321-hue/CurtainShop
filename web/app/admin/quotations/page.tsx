import { CalendarDays, ChevronRight, Plus, UserRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { Badge, baht, ButtonLink, EmptyState, PageHeader, Tabs, thDate } from "@/components/admin/ui";
import { Pagination } from "@/components/admin/Pagination";
import { CARD_PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { verifySession } from "@/lib/admin-auth";

const TABS = ["all", "change", "waiting", "confirmed"] as const;

export default async function Quotations({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login (กันซ้ำเผื่อ proxy พลาด)
  const { tab: tabParam, page: pageParam } = await searchParams;
  const tab = TABS.find((t) => t === tabParam) ?? "all";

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

  // รอแก้ไข = ลูกค้าแจ้งแก้มา รอแอดมินแก้ · รอลูกค้ายืนยัน = ไม่มีเรื่องค้างฝั่งร้าน รอลูกค้ากดยืนยัน
  const change = rows.filter((q) => q.change_requested);
  const waiting = rows.filter((q) => !q.confirmed_at && !q.change_requested);
  const confirmed = rows.filter((q) => q.confirmed_at);
  const tabRows = { all: rows, change, waiting, confirmed }[tab];

  // แบ่งหน้า (การ์ดใหญ่ 10 ใบต่อหน้า เหมือนหน้าใบประเมินราคา)
  //   ตัดจากรายการที่ดึงมาแล้ว ไม่ใช้ skip/take ใน DB: แท็บ "รอแก้ไข" ดูจาก details (JSON) ต้องดึงทั้งหมดมานับอยู่แล้ว
  const range = pageRange(tabRows.length, parsePage(pageParam), CARD_PAGE_SIZE);
  const list = tabRows.slice(range.skip, range.skip + range.take);
  const total = rows.reduce((s, q) => s + Number(q.total_amount), 0);

  return (
    <>
      <PageHeader title="ใบเสนอราคา" sub={`ทั้งหมด ${rows.length} ใบ · มูลค่ารวม ${baht(total)}`}>
        <ButtonLink href="/admin/estimates"><Plus size={18} /> ทำจากใบประเมินราคา</ButtonLink>
      </PageHeader>

      <Tabs
        basePath="/admin/quotations"
        active={tab}
        tabs={[
          { key: "all", label: "ทั้งหมด", count: rows.length },
          { key: "change", label: "รอแก้ไข", count: change.length },
          { key: "waiting", label: "รอลูกค้ายืนยัน", count: waiting.length },
          { key: "confirmed", label: "ลูกค้ายืนยันแล้ว", count: confirmed.length },
        ]}
      />

      {!list.length && <EmptyState>ไม่มีใบเสนอราคาในหมวดนี้</EmptyState>}

      <div className="space-y-3">
        {list.map((q) => (
          <div key={q.quotation_id} className="bg-card border border-border rounded-xl p-5 flex flex-wrap items-center gap-x-8 gap-y-4">
            {/* เลขที่ + ลูกค้า */}
            <div className="min-w-56 flex-1">
              <p className="text-sm text-muted-foreground font-mono">{q.flowaccount_serial ?? `#${q.quotation_id}`}</p>
              <p className="text-xl font-semibold">{q.customer}</p>
              {q.project_name && <p className="text-base text-muted-foreground">{q.project_name}</p>}
            </div>

            {/* รายละเอียด */}
            <div className="space-y-1.5 text-base min-w-52">
              <p className="flex items-center gap-2"><CalendarDays size={17} className="text-muted-foreground" /> {thDate(q.created_at)}</p>
              <p className="flex items-center gap-2"><UserRound size={17} className="text-muted-foreground" /> ผู้จัดทำ {q.admin_name}</p>
            </div>

            {/* สถานะ */}
            <div className="flex flex-col gap-2 items-start min-w-40">
              {q.confirmed_at && <Badge color="emerald" size="lg">ลูกค้ายืนยันแล้ว</Badge>}
              {q.change_requested && <Badge color="red" size="lg">ลูกค้าแจ้งแก้ไข</Badge>}
              {!q.confirmed_at && !q.change_requested && <Badge color="amber" size="lg">รอลูกค้ายืนยัน</Badge>}
            </div>

            {/* ยอดเงิน + ปุ่ม */}
            <div className="ml-auto flex items-center gap-5">
              <div className="text-right">
                <p className="text-sm text-muted-foreground">รวมทั้งสิ้น</p>
                <p className="text-2xl font-bold font-mono">{baht(q.total_amount)}</p>
                <p className="text-sm text-muted-foreground">มัดจำ {baht(q.deposit_amount)}</p>
              </div>
              <ButtonLink href={`/admin/quotations/${q.quotation_id}`} variant="outline">
                ดูรายละเอียด <ChevronRight size={18} />
              </ButtonLink>
            </div>
          </div>
        ))}
      </div>

      <Pagination
        page={range.page}
        totalPages={range.totalPages}
        totalRows={tabRows.length}
        from={range.from}
        to={range.to}
        basePath="/admin/quotations"
        query={{ tab: tab === "all" ? undefined : tab }}
      />
    </>
  );
}
