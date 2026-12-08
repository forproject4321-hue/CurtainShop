// หน้าใบประเมินราคาจากลูกค้า (ส่งมาผ่าน LINE LIFF) → แอดมินติดต่อลูกค้า → วัดหน้างาน → ทำใบเสนอราคา (Use Case 12)
//   ไล่ตาม Activity Diagram (ภาพที่ 3-4): ยังไม่ได้ติดต่อ → ติดต่อแล้ว (รอวัดหน้างาน) → ทำใบเสนอราคาแล้ว
//   ?tab=todo | contacted | done | all  ไม่ส่งมา = ยังไม่ได้ติดต่อ
//   ?page=2  หน้าที่เท่าไร (หน้าละ CARD_PAGE_SIZE ใบ ดู lib/pagination.ts) เปลี่ยนแท็บแล้วกลับไปหน้า 1
//   ข้อมูลทั้งหมดดึงจาก lib/estimates.ts (Prisma)
import { CalendarDays, Check, ChevronRight, Clock, Home, Phone, Ruler } from "lucide-react";
import { verifySession } from "@/lib/admin-auth";
import { countByTab, listEstimates, stageOf, TABS, type Stage, type Tab } from "@/lib/estimates";
import { CARD_PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { Badge, baht, ButtonLink, EmptyState, PageHeader, Tabs, thDate } from "@/components/admin/ui";
import { EstimateContactControl } from "@/components/admin/EstimateContactControl";
import { Pagination } from "@/components/admin/Pagination";

// ============================================================
// บล็อก 1: หน้าตาของแต่ละขั้นตอน
// ============================================================
const STAGE_STYLE: Record<Stage, { stripe: string; label: string; color: "amber" | "blue" | "emerald" }> = {
  new: { stripe: "border-l-amber-500", label: "ยังไม่ได้ติดต่อ", color: "amber" },
  contacted: { stripe: "border-l-blue-500", label: "ติดต่อแล้ว · รอวัดหน้างาน", color: "blue" },
  quoted: { stripe: "border-l-emerald-500", label: "ทำใบเสนอราคาแล้ว", color: "emerald" },
};

const DAY_MS = 24 * 60 * 60 * 1000;

// ลูกค้ารอมานานแค่ไหน: ส่งมาวันนี้ → "ส่งมาวันนี้" · 3 วันก่อน → "รอมาแล้ว 3 วัน"
function waitedText(createdAt: Date) {
  const days = Math.floor((Date.now() - createdAt.getTime()) / DAY_MS);
  if (days <= 0) return "ส่งมาวันนี้";
  return `รอมาแล้ว ${days} วัน`;
}

// ============================================================
// บล็อก 2: หน้าใบประเมินราคา
// ============================================================
export default async function Estimates({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login

  const { tab: tabParam, page: pageParam } = await searchParams;
  const tab: Tab = TABS.find((key) => key === tabParam) ?? "todo";

  // ต้องรู้จำนวนทั้งหมดของแท็บก่อน ถึงจะรู้ว่ามีกี่หน้า แล้วค่อยดึงเฉพาะหน้านั้น
  const counts = await countByTab();
  const range = pageRange(counts[tab], parsePage(pageParam), CARD_PAGE_SIZE);
  const list = await listEstimates(tab, range.skip, range.take);

  return (
    <>
      <PageHeader title="ใบประเมินราคา" sub={`ทั้งหมด ${counts.all} ใบ · ยังไม่ได้ติดต่อ ${counts.todo} ราย`} />

      <Tabs
        basePath="/admin/estimates"
        active={tab}
        tabs={[
          { key: "todo", label: "ยังไม่ได้ติดต่อ", count: counts.todo },
          { key: "contacted", label: "ติดต่อแล้ว รอทำใบเสนอราคา", count: counts.contacted },
          { key: "done", label: "ทำใบเสนอราคาแล้ว", count: counts.done },
          { key: "all", label: "ทั้งหมด", count: counts.all },
        ]}
      />

      {list.length === 0 && (
        <EmptyState>{tab === "todo" ? "ติดต่อลูกค้าครบทุกรายแล้ว 🎉" : "ไม่มีใบประเมินราคาในหมวดนี้"}</EmptyState>
      )}

      <div className="space-y-3">
        {list.map((estimate) => {
          const stage = stageOf(estimate);
          const style = STAGE_STYLE[stage];
          return (
            <div key={estimate.estimate_id}
              className={`bg-card border border-border border-l-4 ${style.stripe} rounded-xl p-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(190px,1.2fr)_minmax(150px,0.8fr)_minmax(170px,1fr)_auto] lg:items-center`}>
              {/* ลูกค้า */}
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">ใบประเมิน #{estimate.estimate_id}</p>
                <p className="text-xl font-semibold">{estimate.customer}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  LINE: <span className="font-medium text-foreground">{estimate.display_name}</span>
                </p>
                {estimate.phone ? (
                  <a href={`tel:${estimate.phone}`} className="mt-1 inline-flex items-center gap-1.5 text-base font-medium text-primary hover:underline">
                    <Phone size={16} /> {estimate.phone}
                  </a>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">ไม่มีเบอร์โทร · ติดต่อทาง LINE</p>
                )}
              </div>

              {/* รายละเอียด */}
              <div className="space-y-1.5 text-base">
                <p className="flex items-center gap-2"><Ruler size={17} className="text-muted-foreground" /> {estimate.item_count} รายการ</p>
                <p className="flex items-center gap-2"><Home size={17} className="text-muted-foreground" /> {estimate.room_count} ห้อง</p>
                <p className="flex items-center gap-2"><CalendarDays size={17} className="text-muted-foreground" /> {thDate(estimate.created_at)}</p>
                {estimate.method === "ai" ? <Badge color="purple">AI วัดจากรูป</Badge> : <Badge>ลูกค้ากรอกขนาดเอง</Badge>}
              </div>

              {/* ขั้นตอนตอนนี้ */}
              <div className="flex flex-col items-start gap-2">
                {stage === "quoted" ? (
                  <>
                    <Badge color={style.color} size="lg"><Check size={14} className="mr-1 inline" />{style.label}</Badge>
                    {estimate.flowaccount_serial && (
                      <p className="text-sm text-muted-foreground">เลขที่ <span className="font-mono">{estimate.flowaccount_serial}</span></p>
                    )}
                  </>
                ) : (
                  <EstimateContactControl key={`${estimate.estimate_id}-${estimate.is_contacted}`}
                    estimateId={estimate.estimate_id} isContacted={estimate.is_contacted} />
                )}
                {stage === "new" && (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-amber-700">
                    <Clock size={15} /> {waitedText(estimate.created_at)}
                  </p>
                )}
                {stage === "contacted" && <p className="text-sm text-muted-foreground">นัดวัดหน้างาน แล้วกดทำใบเสนอราคา</p>}
              </div>

              {/* ราคา + คำสั่งหลักของขั้นตอนนั้น */}
              <div className="flex flex-wrap items-center justify-between gap-4 lg:justify-end">
                <div className="text-left lg:text-right">
                  <p className="text-sm text-muted-foreground">ราคาประเมินเบื้องต้น</p>
                  <p className="text-2xl font-bold font-mono">{baht(estimate.total_price)}</p>
                </div>
                {stage === "new" && (
                  // ปุ่มสีเทากดไม่ได้ จนกว่าจะเปลี่ยนสถานะเป็น "ติดต่อแล้ว" ตามลำดับใน Activity Diagram
                  <span aria-disabled="true"
                    className="inline-flex cursor-not-allowed select-none items-center justify-center gap-1.5 px-5 py-3 rounded-xl text-base font-semibold whitespace-nowrap bg-muted text-muted-foreground opacity-60">
                    ทำใบเสนอราคา <ChevronRight size={18} />
                  </span>
                )}
                {stage === "contacted" && (
                  <ButtonLink href={`/admin/quotations/new?estimate_id=${estimate.estimate_id}`}>
                    ทำใบเสนอราคา <ChevronRight size={18} />
                  </ButtonLink>
                )}
                {stage === "quoted" && (
                  <ButtonLink href={`/admin/quotations/${estimate.quotation_id}`} variant="outline">
                    ดูใบเสนอราคา <ChevronRight size={18} />
                  </ButtonLink>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Pagination
        page={range.page}
        totalPages={range.totalPages}
        totalRows={counts[tab]}
        from={range.from}
        to={range.to}
        basePath="/admin/estimates"
        query={{ tab: tab === "todo" ? undefined : tab }}
      />
    </>
  );
}
