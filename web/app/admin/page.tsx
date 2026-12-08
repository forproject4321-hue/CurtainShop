// หน้าแรกของแอดมินหลัง login: แดชบอร์ดภาพรวมธุรกิจ (Use Case 14, ขอบเขต 1.3.11)
//   ?range=day | month | year  แอดมินเลือกช่วงเวลา (UC 14 ข้อ 1) ไม่ส่งมา = รายเดือน
//   หน้านี้แสดงผลอย่างเดียว ข้อมูลและการคำนวณทั้งหมดอยู่ใน lib/dashboard.ts
import Link from "next/link";
import { Banknote, Calculator, ClipboardCheck, Receipt, ShoppingBag, Timer } from "lucide-react";
import { currentAdmin } from "@/lib/admin-auth";
import { getDashboardData, RANGES, type Range } from "@/lib/dashboard";
import { BarChart } from "@/components/admin/BarChart";
import { Badge, baht, Card, JOB_STATUS, PageHeader, StatusBadge, Table, thDate } from "@/components/admin/ui";

// ============================================================
// บล็อก 1: ตัวช่วยแสดงผล
// ============================================================
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const BUDDHIST_YEAR_OFFSET = 543; // ค.ศ. → พ.ศ.

// ป้ายของช่องในกราฟ (ปี พ.ศ.)
//   ("2026-12-09", "day")   → { label: "9/12",    full: "9 ธ.ค. 2569" }
//   ("2026-12-01", "month") → { label: "ธ.ค.",    full: "ธ.ค. 2569" }
//   ("2026-01-01", "year")  → { label: "2569",    full: "ปี 2569" }
function bucketLabel(key: string, range: Range) {
  const [year, month, day] = key.split("-").map(Number);
  const buddhistYear = year + BUDDHIST_YEAR_OFFSET;
  if (range === "day") return { label: `${day}/${month}`, full: `${day} ${MONTHS[month - 1]} ${buddhistYear}` };
  if (range === "month") return { label: MONTHS[month - 1], full: `${MONTHS[month - 1]} ${buddhistYear}` };
  return { label: String(buddhistYear), full: `ปี ${buddhistYear}` };
}

// ระยะเวลาติดตั้งเป็นข้อความ: 0.5 → "30 นาที" · 3.25 → "3.3 ชม." · 36 → "1.5 วัน" · null → "-"
function duration(hours: number | null) {
  if (hours === null) return "-";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} นาที`;
  if (hours < 24) return `${hours.toFixed(1)} ชม.`;
  return `${(hours / 24).toFixed(1)} วัน`;
}

// เปลี่ยนแปลงจากช่วงก่อนหน้า มีลูกศร + ข้อความ (ไม่ใช้สีอย่างเดียว คนตาบอดสีก็อ่านได้)
//   (1200, 1000) → "▲ 20% จากเดือนก่อน"
function Growth({ current, previous, label }: { current: number; previous: number; label: string }) {
  if (previous === 0) {
    return <span className="text-muted-foreground">{current > 0 ? `ไม่มีข้อมูล${label}ให้เทียบ` : "-"}</span>;
  }
  const percent = ((current - previous) / previous) * 100;
  const up = percent >= 0;
  return (
    <span className={up ? "text-emerald-700" : "text-red-700"}>
      {up ? "▲" : "▼"} {Math.abs(percent).toFixed(0)}% จาก{label}
    </span>
  );
}

function Kpi({ icon: Icon, label, value, sub }: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 h-full">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon size={16} /> {label}</p>
      <p className="text-2xl font-bold font-mono mt-1">{value}</p>
      <p className="text-xs mt-1">{sub}</p>
    </div>
  );
}

// ตารางช่าง: เกินกี่คนถึงให้เลื่อนในกล่อง (ช่างร้านผ้าม่านมีไม่กี่คน ไม่ต้องแบ่งหน้า)
//   max-h-72 สูงพอดีหัวตาราง + 5 แถว
const TECHNICIAN_VISIBLE_ROWS = 5;
const TECHNICIAN_SCROLL_HEIGHT = "max-h-72";

// สีตามหมวดหมู่ (ลำดับ category_id คงที่): ทอง / น้ำเงิน · หมวดที่เกินมา = เทา
const SERIES_COLORS = ["#b5831f", "#2a78d6"];
const OTHER_COLOR = "#a1a1aa";

// ============================================================
// บล็อก 2: หน้าแดชบอร์ด
// ============================================================
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const admin = await currentAdmin(); // ยังไม่ login → ไปหน้า login
  const isOwner = admin?.role === "owner";

  const { range: rangeParam } = await searchParams;
  let range: Range = "month";
  if (rangeParam === "day" || rangeParam === "month" || rangeParam === "year") range = rangeParam;
  const R = RANGES[range];

  // พนักงาน: ไม่ดึงตัวเลขเงินจากฐานข้อมูลเลย (data.money = null)
  const data = await getDashboardData(range, isOwner);
  const money = data.money;

  // จุดในกราฟรายได้ เช่น { key: "2026-12-01", value: 15000, label: "ธ.ค.", full: "ธ.ค. 2569" }
  const points = (money?.trend ?? []).map((point) => ({ ...point, ...bucketLabel(point.key, range) }));
  const salesByCategory = money?.salesByCategory ?? [];
  const salesCurrent = salesByCategory.reduce((sum, category) => sum + category.current, 0);
  const salesPrevious = salesByCategory.reduce((sum, category) => sum + category.previous, 0);
  const salesWithAmount = salesByCategory.filter((category) => category.current > 0);
  const revenueCurrent = money?.revenueCurrent ?? 0;
  const noData = revenueCurrent === 0 && salesCurrent === 0 && data.jobs.created === 0 && data.jobs.done === 0;
  const technicianOverflow = data.technicians.length > TECHNICIAN_VISIBLE_ROWS;

  return (
    <>
      <PageHeader title="ภาพรวมธุรกิจ"
        sub={`ข้อมูล ณ ${thDate(new Date(), true)} · เข้าสู่ระบบเป็น${isOwner ? "เจ้าของร้าน" : "พนักงาน"}`}>
        <nav className="flex gap-1 bg-muted rounded-xl p-1" aria-label="ช่วงเวลา">
          {(Object.keys(RANGES) as Range[]).map((key) => (
            <Link key={key} href={`/admin?range=${key}`} aria-current={key === range ? "page" : undefined}
              className={`px-4 py-2 rounded-lg text-base font-medium ${key === range ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {RANGES[key].label}
            </Link>
          ))}
        </nav>
      </PageHeader>

      {/* UC 14 Alternate Flow */}
      {/*   พนักงาน: ไม่ได้ดึงเงิน (รายได้/ยอดขาย = 0) → noData ขึ้นกับงานอย่างเดียว = ช่วงนี้ไม่มีงานใหม่และงานเสร็จ */}
      {/* แถบเตี้ยบรรทัดเดียว (ไม่ใช้ EmptyState เพราะกล่องสูง ดูเหมือนช่องว่างรอใส่ของ) */}
      {noData && (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-2.5 text-center text-sm text-muted-foreground">
          ไม่พบข้อมูลในช่วงเวลานี้ ({R.current})
        </p>
      )}

      <div className={`grid grid-cols-2 gap-3 ${money ? "lg:grid-cols-4" : "lg:grid-cols-2"}`}>
        {money && (
          <>
            <Kpi icon={Banknote} label={`รายได้${R.current}`} value={baht(money.revenueCurrent)}
              sub={<Growth current={money.revenueCurrent} previous={money.revenuePrevious} label={R.prev} />} />
            <Kpi icon={ShoppingBag} label={`ยอดขาย${R.current} (ก่อน VAT)`} value={baht(salesCurrent)}
              sub={<Growth current={salesCurrent} previous={salesPrevious} label={R.prev} />} />
          </>
        )}
        <Kpi icon={ClipboardCheck} label={`งานที่เสร็จ${R.current}`} value={`${data.jobs.done} งาน`}
          sub={<span className="text-muted-foreground">งานใหม่ {data.jobs.created} งาน · {R.prev} เสร็จ {data.jobs.donePrevious}</span>} />
        <Kpi icon={Timer} label="ระยะเวลาติดตั้งเฉลี่ย" value={duration(data.jobs.avgHours)}
          sub={<span className="text-muted-foreground">จากเริ่มงานถึงเสร็จ ({R.current})</span>} />
      </div>

      {money && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title={`รายได้ ${money.trendLabel}`} className="lg:col-span-2">
          <p className="px-4 -mt-1 pb-3 text-xs text-muted-foreground">
            เงินที่ได้รับแล้วทั้งเงินสดและ QR ตามวันที่ชำระ
            {/* บอกว่าก่อนหน้านี้ไม่มีข้อมูลในระบบ กันเข้าใจผิดว่าร้านไม่มีรายได้ */}
            {range === "year" && money.dataSinceYear !== null && ` · ระบบเริ่มเก็บข้อมูลปี ${money.dataSinceYear + BUDDHIST_YEAR_OFFSET}`}
          </p>
          <BarChart data={points} unitLabel="รายได้" />
        </Card>

        <Card title={`ยอดขายแยกประเภท (${R.current})`}>
          <div className="px-4 pb-4 space-y-4">
            {salesCurrent === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">ไม่พบข้อมูลในช่วงเวลานี้</p>
            ) : (
              <>
                {/* แถบสัดส่วน มีช่องว่าง 2px ระหว่างส่วน */}
                <div className="flex gap-[2px] h-4" role="img"
                  aria-label={salesByCategory.map((category) => `${category.name} ${baht(category.current)}`).join(", ")}>
                  {salesWithAmount.map((category) => (
                    <div key={category.category_id} className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
                      style={{
                        width: `${(category.current / salesCurrent) * 100}%`,
                        background: SERIES_COLORS[salesByCategory.indexOf(category)] ?? OTHER_COLOR,
                      }} />
                  ))}
                </div>
                <ul className="space-y-2.5">
                  {salesByCategory.map((category, index) => (
                    <li key={category.category_id} className="flex items-center gap-2 text-sm">
                      <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: SERIES_COLORS[index] ?? OTHER_COLOR }} />
                      <span className="flex-1">{category.name}</span>
                      <span className="font-mono font-semibold">{baht(category.current)}</span>
                      <span className="w-12 text-right text-muted-foreground">{((category.current / salesCurrent) * 100).toFixed(0)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="text-xs text-muted-foreground border-t border-border pt-3">
              จากใบเสนอราคาที่ลูกค้ายืนยัน{R.current} · {R.prev} {baht(salesPrevious)}
            </p>
          </div>
        </Card>
      </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title={`ผลการทำงานของช่าง (${R.current})`} className="lg:col-span-2">
          {technicianOverflow && (
            <p className="px-4 -mt-1 pb-2 text-xs text-muted-foreground">
              ช่างทั้งหมด {data.technicians.length} คน · เลื่อนในตารางเพื่อดูเพิ่ม
            </p>
          )}
          <Table headers={["ช่าง", `งานเสร็จ${R.current}`, "เวลาติดตั้งเฉลี่ย", "งานเสร็จทั้งหมด", "นัดที่จะถึง"]} empty={!data.technicians.length}
            scrollHeight={technicianOverflow ? TECHNICIAN_SCROLL_HEIGHT : undefined}>
            {data.technicians.map((technician) => (
              <tr key={technician.technician_id}>
                <td>{technician.name}</td>
                <td className="font-mono">{technician.done}</td>
                <td>{duration(technician.avgHours)}</td>
                <td className="font-mono">{technician.doneAll}</td>
                <td className="font-mono">{technician.upcoming}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="สถานะงานทั้งหมดตอนนี้">
          <div className="px-4 pb-4 space-y-2">
            {Object.keys(JOB_STATUS).map((status) => (
              <div key={status} className="flex items-center justify-between text-sm">
                <StatusBadge map={JOB_STATUS} status={status} />
                <span className="font-mono font-bold">{data.statusCount[status] ?? 0}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
          <Link href="/admin/estimates">
            <Kpi icon={Calculator} label="ใบประเมินรอติดต่อ" value={`${data.estimatesWaiting} ใบ`}
              sub={<span className="text-muted-foreground">ลูกค้ารอนัดดูหน้างาน</span>} />
          </Link>
          <Link href="/admin/invoices">
            {/* มูลค่ารวม: เจ้าของร้านเท่านั้น · พนักงานเห็นแค่จำนวนใบ */}
            <Kpi icon={Receipt} label="ใบวางบิลรอชำระ" value={`${data.unpaidCount} ใบ`}
              sub={money && <span className="text-muted-foreground">มูลค่า {baht(money.unpaidTotal)}</span>} />
          </Link>
        </div>
        <Card title="ใบเสนอราคาล่าสุด" className="lg:col-span-2">
          <Table headers={["เลขที่", "ลูกค้า", "ยอดรวม", "วันที่", "สถานะ"]} empty={!data.recentQuotations.length}>
            {data.recentQuotations.map((quotation) => (
              <tr key={quotation.quotation_id} className="hover:bg-muted/30">
                <td className="font-mono text-xs">
                  <Link href={`/admin/quotations/${quotation.quotation_id}`} className="text-primary hover:underline">
                    {quotation.serial ?? `#${quotation.quotation_id}`}
                  </Link>
                </td>
                <td>{quotation.customer}</td>
                <td className="font-mono">{baht(quotation.total)}</td>
                <td className="text-muted-foreground">{thDate(quotation.created_at)}</td>
                <td>
                  {quotation.confirmed
                    ? <Badge color="emerald">ลูกค้ายืนยันแล้ว</Badge>
                    : <Badge color="amber">รอลูกค้ายืนยัน</Badge>}
                </td>
              </tr>
            ))}
          </Table>
          {/* แดชบอร์ดแสดงแค่ 5 ใบล่าสุด รายการทั้งหมด (แบ่งหน้า + ค้นหา) อยู่ในหน้าใบเสนอราคา */}
          <div className="border-t border-border px-4 py-2.5 text-right">
            <Link href="/admin/quotations" className="text-sm font-medium text-primary hover:underline">
              ดูใบเสนอราคาทั้งหมด →
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
