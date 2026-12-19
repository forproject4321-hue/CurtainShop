// หน้าใบประเมินราคาจากลูกค้า (ส่งมาผ่าน LINE LIFF) → แอดมินติดต่อลูกค้า → วัดหน้างาน → ทำใบเสนอราคา (Use Case 12)
//   ไล่ตาม Activity Diagram (ภาพที่ 3-4): ยังไม่ได้ติดต่อ → ติดต่อแล้ว (รอวัดหน้างาน) → ทำใบเสนอราคาแล้ว
//   ?tab=todo | contacted | done | all  ไม่ส่งมา = ยังไม่ได้ติดต่อ
//   ข้อมูลทั้งหมดดึงจาก lib/estimates.ts
//   หน้าตาเหมือนหน้าใบเสนอราคา (ชิ้นส่วนกลางใน components/admin/list-ui.tsx)
//     แบบ B ใน docs/design-mockups/estimates-actions-options.png:
//     สถานะเป็นปุ่มเลือก ▾ · ปุ่มทำใบเสนอราคาโผล่เฉพาะแถวที่ติดต่อแล้ว
//     ช่องทางติดต่อ: ชื่อ LINE อยู่ใต้ชื่อลูกค้า · เบอร์โทรมีคอลัมน์ของตัวเอง (ปุ่มแชท LINE OA ไม่ทำ: รหัสลูกค้าคนละ provider)
//     กดตรงไหนของแถวก็ได้ = เปิดหน้ารายละเอียด (ปุ่ม/ลิงก์ในแถวทำงานของมันเอง ไม่เปิดหน้า)
import { Check, ChevronRight, Phone } from "lucide-react";
import { verifySession } from "@/lib/admin-auth";
import { countByTab, listEstimates, stageOf, TABS, type EstimateRow, type Stage, type Tab } from "@/lib/estimates";
import { PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { baht, ButtonLink, thDate } from "@/components/admin/ui";
import {
  daysSince, FilterPills, ListCard, ListEmpty, ListFooter, ListHeader, listHref, ListTable, MobileList,
  Pill, RowChevron, WaitingDays,
} from "@/components/admin/list-ui";
import { EstimateContactControl } from "@/components/admin/EstimateContactControl";
import { Pagination } from "@/components/admin/Pagination";
import { ClickableRow } from "@/components/admin/ClickableRow";

// ============================================================
// บล็อก 1: ค่าคงที่
// ============================================================

// ป้าย "รอมาแล้ว" (เฉพาะใบที่ยังไม่ได้ติดต่อ) เปลี่ยนสีเมื่อลูกค้ารอนานเกินนี้ (วัน)
// TODO: ถามร้านว่าลูกค้าส่งใบประเมินมาแล้ว ควรติดต่อกลับภายในกี่วัน (ตอนนี้ตั้งเอง: 2 วันเหลือง, 4 วันแดง)
const WAIT_WARN_DAYS = 2;
const WAIT_LATE_DAYS = 4;

// ลิงก์แท็บ: แท็บแรก (todo) = ค่าเริ่มต้น ไม่ต้องมี ?tab · คำค้นติดไปด้วย กดเปลี่ยนแท็บแล้วผลค้นไม่หาย
//   ("todo", "") → "/admin/estimates" · ("done", "สมชาย") → "/admin/estimates?tab=done&q=สมชาย"
function tabHref(tab: Tab, search: string): string {
  let tabValue: string | undefined = tab;
  if (tab === "todo") tabValue = undefined;
  return listHref("/admin/estimates", { tab: tabValue, q: search });
}

// ============================================================
// บล็อก 2: หน้าใบประเมินราคา
// ============================================================
export default async function Estimates({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login

  const { tab: tabParam, page: pageParam, q: searchParam } = await searchParams;
  // คำค้นจากช่องค้นหาบนแถบด้านบน (TopBar.tsx) เช่น ?q=สมชาย · ไม่มี = ""
  const search = (searchParam ?? "").trim();
  const tab: Tab = TABS.find((key) => key === tabParam) ?? "todo";

  // ต้องรู้จำนวนทั้งหมดของแท็บก่อน ถึงจะรู้ว่ามีกี่หน้า แล้วค่อยดึงเฉพาะหน้านั้น
  const counts = await countByTab(search);
  const range = pageRange(counts[tab], parsePage(pageParam), PAGE_SIZE);
  const list = await listEstimates(tab, search, range.skip, range.take);

  const now = new Date(); // ใช้นับวันที่ลูกค้ารอ (ทุกแถวใช้เวลาเดียวกัน)
  // คอลัมน์ "รอมาแล้ว" มีเฉพาะแท็บที่มีใบยังไม่ได้ติดต่อ (แท็บติดต่อแล้ว/ทำใบเสนอราคาแล้ว ไม่มีใครรอ)
  const showWaiting = tab === "todo" || tab === "all";

  return (
    <ListCard>
      <ListHeader title="ใบประเมินราคา" sub={`ทั้งหมด ${counts.all} ใบ · ยังไม่ได้ติดต่อ ${counts.todo} ราย`}>
        <FilterPills
          active={tab}
          tabs={[
            { key: "todo", label: "ยังไม่ได้ติดต่อ", count: counts.todo, href: tabHref("todo", search) },
            { key: "contacted", label: "ติดต่อแล้ว รอทำใบเสนอราคา", count: counts.contacted, href: tabHref("contacted", search) },
            { key: "done", label: "ทำใบเสนอราคาแล้ว", count: counts.done, href: tabHref("done", search) },
            { key: "all", label: "ทั้งหมด", count: counts.all, href: tabHref("all", search) },
          ]}
        />
      </ListHeader>

      {list.length === 0 && (
        <ListEmpty><EmptyText tab={tab} search={search} /></ListEmpty>
      )}

      {/* ตาราง: iPad นอน (lg) ซ่อนจำนวนรายการ + วันที่ส่ง (ดูความเก่าจาก "รอมาแล้ว" แทน) · คอม (xl) ครบ · มือถือ + iPad ตั้ง ใช้การ์ดด้านล่าง */}
      {list.length > 0 && (
        <ListTable>
            <thead>
              <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
                <th className="py-3 pr-4 font-medium whitespace-nowrap">เลขที่</th>
                <th className="py-3 pr-4 font-medium">ลูกค้า</th>
                <th className="py-3 pr-4 font-medium hidden xl:table-cell">รายการ</th>
                <th className="py-3 pr-4 font-medium hidden xl:table-cell">วันที่ส่ง</th>
                {/* pr-10: ตัวเลขชิดขวา ถัดไปเป็นป้ายสถานะชิดซ้าย เว้น 40px ไม่งั้นสองช่องดูติดกัน · iPad นอน เว้น 24px พอ (ที่แคบ) */}
                <th className="py-3 pr-6 xl:pr-10 font-medium text-right">ราคาประเมิน</th>
                {showWaiting && <th className="py-3 pr-4 font-medium hidden lg:table-cell text-center">รอมาแล้ว</th>}
                <th className="py-3 pr-4 font-medium">สถานะ</th>
                <th className="py-3 pr-4 font-medium">เบอร์โทร</th>
                {/* w-px = คอลัมน์คำสั่งกว้างเท่าปุ่มพอดี ไม่รับที่ว่างที่เหลือ (ไม่งั้นปุ่มไปกองขวาสุด ห่างจากช่องติดต่อ) */}
                <th className="w-px py-3"><span className="sr-only">คำสั่ง</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((estimate) => {
                const stage = stageOf(estimate);
                return (
                  // กดตรงไหนของแถวก็ได้ = เปิดหน้ารายละเอียด (เหมือนหน้าใบเสนอราคา)
                  <ClickableRow
                    key={estimate.estimate_id}
                    href={`/admin/estimates/${estimate.estimate_id}`}
                  >
                    {/* เลขที่: ชี้ที่แถวแล้วเปลี่ยนสี + ขีดเส้นใต้ */}
                    <td className="py-5 pr-4 whitespace-nowrap tabular-nums group-hover:text-primary group-hover:underline">#{estimate.estimate_id}</td>

                    <td className="py-5 pr-4 min-w-40">
                      <CustomerCell estimate={estimate} />
                    </td>

                    <td className="py-5 pr-4 hidden xl:table-cell whitespace-nowrap text-muted-foreground">
                      {estimate.item_count} รายการ · {estimate.set_count} ชุด
                    </td>

                    <td className="py-5 pr-4 hidden xl:table-cell whitespace-nowrap text-muted-foreground tabular-nums">{thDate(estimate.created_at)}</td>

                    <td className="py-5 pr-6 xl:pr-10 text-right whitespace-nowrap tabular-nums">{baht(estimate.total_price)}</td>

                    {/* นับวันเฉพาะใบที่ยังไม่ได้ติดต่อ */}
                    {showWaiting && (
                      <td className="py-5 pr-4 hidden lg:table-cell text-center">
                        {stage === "new" && (
                          <WaitingDays days={daysSince(estimate.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />
                        )}
                      </td>
                    )}

                    <td className="py-5 pr-4">
                      <ContactStatus estimate={estimate} stage={stage} />
                    </td>

                    <td className="py-5 pr-4 whitespace-nowrap">
                      <PhoneLink phone={estimate.phone} />
                    </td>

                    {/* ปุ่มหลัก + › อยู่ช่องเดียวกัน ชิดขวา (แยกคอลัมน์แล้วมีช่องว่างโหว่ตรงกลาง) */}
                    <td className="w-px py-5 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <MainAction estimate={estimate} stage={stage} size="sm" />
                        <RowChevron href={`/admin/estimates/${estimate.estimate_id}`} />
                      </div>
                    </td>
                  </ClickableRow>
                );
              })}
            </tbody>
        </ListTable>
      )}

      {/* มือถือ: การ์ดทีละใบ · ไม่กดทั้งการ์ด (นิ้วกดง่ายพลาดโดนปุ่มในการ์ด) → ปุ่มดูรายละเอียดอยู่ล่างการ์ด */}
      {list.length > 0 && (
        <MobileList>
          {list.map((estimate) => {
            const stage = stageOf(estimate);
            return (
              <div key={estimate.estimate_id} className="space-y-3 border-b border-soft-line py-4 last:border-0">
                {/* บรรทัด 1: เลขที่ + วันที่ส่ง (ซ้าย) · รอมาแล้ว (ขวา) */}
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground tabular-nums">
                  <span>#{estimate.estimate_id} · {thDate(estimate.created_at)}</span>
                  {stage === "new" && (
                    <WaitingDays days={daysSince(estimate.created_at, now)} warnDays={WAIT_WARN_DAYS} lateDays={WAIT_LATE_DAYS} />
                  )}
                </div>

                {/* บรรทัด 2: ลูกค้า (ซ้าย) · ราคาประเมิน (ขวา) */}
                <div className="flex items-start justify-between gap-3">
                  <CustomerCell estimate={estimate} />
                  <div className="text-right">
                    <p className="text-base tabular-nums">{baht(estimate.total_price)}</p>
                    <p className="text-sm text-muted-foreground">{estimate.item_count} รายการ · {estimate.set_count} ชุด</p>
                  </div>
                </div>

                {/* สถานะ (ซ้าย) · เบอร์โทร (ขวา) */}
                <div className="flex items-center justify-between gap-3">
                  <ContactStatus estimate={estimate} stage={stage} />
                  <PhoneLink phone={estimate.phone} />
                </div>

                {/* ติดต่อแล้ว = 2 ปุ่มกว้างเท่ากัน · ขั้นอื่นไม่มีปุ่มหลัก → ปุ่มดูรายละเอียดเต็มแถว */}
                <div className={`grid gap-3 [&>*]:w-full ${stage === "contacted" ? "grid-cols-2" : "grid-cols-1"}`}>
                  <ButtonLink href={`/admin/estimates/${estimate.estimate_id}`} variant="plain">ดูรายละเอียด</ButtonLink>
                  <MainAction estimate={estimate} stage={stage} size="md" />
                </div>
              </div>
            );
          })}
        </MobileList>
      )}

      <ListFooter>
        <Pagination
          page={range.page}
          totalPages={range.totalPages}
          totalRows={counts[tab]}
          from={range.from}
          to={range.to}
          basePath="/admin/estimates"
          query={{ tab: tab === "todo" ? undefined : tab, q: search || undefined }}
        />
      </ListFooter>
    </ListCard>
  );
}

// ข้อความตอนไม่มีรายการ: ค้นแล้วไม่เจอ / แท็บยังไม่ได้ติดต่อว่าง (ติดต่อครบแล้ว) / แท็บอื่นว่าง
function EmptyText({ tab, search }: { tab: Tab; search: string }) {
  if (search) return <>ไม่พบใบประเมินราคาที่ตรงกับ &quot;{search}&quot;</>;
  if (tab === "todo") return <>ติดต่อลูกค้าครบทุกรายแล้ว 🎉</>;
  return <>ไม่มีใบประเมินราคาในหมวดนี้</>;
}

// ============================================================
// บล็อก 3: ชิ้นส่วนในแถว (ใช้ทั้งตารางและการ์ดมือถือ)
// ============================================================

// ลูกค้า: ชื่อ (ตัวหนา) · ชื่อ LINE (ไว้ค้นหาแชทลูกค้าใน LINE OA)
function CustomerCell({ estimate }: { estimate: EstimateRow }) {
  return (
    <div className="min-w-0">
      <p className="font-semibold">{estimate.customer}</p>
      <p className="text-sm text-muted-foreground">LINE: {estimate.display_name}</p>
    </div>
  );
}

// เบอร์โทรลูกค้า: กดแล้วโทรออก (บนมือถือ/iPad) · ไม่มีเบอร์ = "-" (ติดต่อทาง LINE ตามชื่อ LINE ใต้ชื่อลูกค้า)
//   สีเทาเป็นข้อมูลรอง (เหมือนวันที่ส่ง) ไม่แย่งสายตาชื่อลูกค้ากับราคา · ชี้เมาส์ = เปลี่ยนเป็นสีทอง
//   ข้อมูลจากคอลัมน์ customer.phone
function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone) return <span className="text-muted-foreground">-</span>;
  return (
    <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums text-muted-foreground hover:text-primary hover:underline">
      <Phone size={15} /> {phone}
    </a>
  );
}

// สถานะ: ทำใบเสนอราคาแล้ว = ป้ายเขียว + เลขที่ใบเสนอราคา (เปลี่ยนไม่ได้แล้ว) · ยังไม่ทำ = ปุ่มเลือก ▾
//   key = ค่าจาก server: router.refresh() แล้วค่าเปลี่ยน ปุ่มเลือกจะเริ่มใหม่ตามค่าจริง
function ContactStatus({ estimate, stage }: { estimate: EstimateRow; stage: Stage }) {
  if (stage === "quoted") {
    return (
      <div className="flex flex-col items-start gap-1">
        <Pill color="emerald"><Check size={14} /> ทำใบเสนอราคาแล้ว</Pill>
        {estimate.flowaccount_serial && (
          <span className="text-sm text-muted-foreground tabular-nums">{estimate.flowaccount_serial}</span>
        )}
      </div>
    );
  }
  return (
    <EstimateContactControl
      key={`${estimate.estimate_id}-${estimate.is_contacted}`}
      estimateId={estimate.estimate_id}
      isContacted={estimate.is_contacted}
    />
  );
}

// ปุ่มคำสั่งหลัก: มีเฉพาะแถว "ติดต่อแล้ว" = ปุ่มทึบ "ทำใบเสนอราคา" (งานถัดไปของแถวนี้ ตาม Activity Diagram)
//   ยังไม่ได้ติดต่อ = ไม่มีปุ่ม (เลือกสถานะ "ติดต่อแล้ว" ก่อน ปุ่มจะโผล่เอง)
//   ทำใบแล้ว = ไม่มีปุ่ม (กดแถวเข้าหน้ารายละเอียด มีลิงก์ไปใบเสนอราคาอยู่ในนั้น)
//   size: sm = ในตาราง · md = การ์ดมือถือ (ใหญ่ กดง่าย)
function MainAction({ estimate, stage, size }: { estimate: EstimateRow; stage: Stage; size: "sm" | "md" }) {
  if (stage !== "contacted") return null;
  return (
    <ButtonLink href={`/admin/quotations/new?estimate_id=${estimate.estimate_id}`} size={size}>
      ทำใบเสนอราคา <ChevronRight size={16} />
    </ButtonLink>
  );
}
