// หน้าแรกของแอดมินหลัง login: แดชบอร์ดภาพรวมธุรกิจ (Use Case 14, ขอบเขต 1.3.11)
//   ?range=day | month | year  แอดมินเลือกช่วงเวลา (UC 14 ข้อ 1) ไม่ส่งมา = รายเดือน
//   หน้านี้แสดงผลอย่างเดียว ข้อมูลและการคำนวณทั้งหมดอยู่ใน lib/dashboard.ts
import Link from "next/link";
import { Banknote, Calculator, ClipboardCheck, Receipt, ShoppingBag, Timer } from "lucide-react";
import { currentAdmin } from "@/lib/admin-auth";
import { getDashboardData, RANGES, type Range } from "@/lib/dashboard";
import { BarChart } from "@/components/admin/BarChart";
import { ClickableRow } from "@/components/admin/ClickableRow";
import { Pill } from "@/components/admin/list-ui";
import { baht, JOB_STATUS, thDate } from "@/components/admin/ui";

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

// เปลี่ยนแปลงจากช่วงก่อนหน้า มีลูกศร + ตัวเลข (ไม่ใช้สีอย่างเดียว คนตาบอดสีก็อ่านได้)
//   (1200, 1000) → "▲ 20%" · (800, 1000) → "▼ 20%" · (500, 0) → "-" (ช่วงก่อนไม่มีข้อมูลให้เทียบ)
//   onDark = อยู่บนการ์ดสีเข้ม ต้องใช้เขียว/แดงสว่างขึ้น ไม่งั้นมองไม่เห็น
function Growth({ current, previous, onDark = false }: { current: number; previous: number; onDark?: boolean }) {
  if (previous === 0) return <span>-</span>;
  const percent = ((current - previous) / previous) * 100;
  const up = percent >= 0;
  let color = up ? "text-emerald-700" : "text-red-700";
  if (onDark) color = up ? "text-emerald-300" : "text-red-300";
  return (
    <span className={`font-semibold ${color}`}>
      {up ? "▲" : "▼"} {Math.abs(percent).toFixed(0)}%
    </span>
  );
}

// การ์ดตัวเลขสรุป: ชื่อ + ไอคอน · ตัวเลขใหญ่ · บรรทัดล่างเทียบช่วงก่อน (ซ้าย) กับ % (ขวา)
//   highlight = การ์ดสีเข้มใบเดียว (รายได้) ให้ตาไปที่ตัวเลขสำคัญที่สุดก่อน
function Kpi({ icon: Icon, label, value, footLeft, footRight, highlight = false }: {
  icon: React.ElementType;
  label: string;
  value: string;
  footLeft: React.ReactNode;  // เช่น "เดือนก่อน ฿156,100.00"
  footRight?: React.ReactNode; // เช่น <Growth /> ▲ 18%
  highlight?: boolean;
}) {
  let card = "bg-card";
  let muted = "text-muted-foreground";
  let iconTile = "bg-primary/10 text-primary";
  let line = "border-soft-line";
  if (highlight) {
    card = "bg-foreground text-background";
    muted = "text-background/70";
    iconTile = "bg-background/10 text-amber-300";
    line = "border-background/15";
  }
  return (
    <div className={`${card} rounded-2xl shadow-card p-5 h-full flex flex-col`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-base ${muted}`}>{label}</p>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTile}`}><Icon size={20} /></span>
      </div>
      <p className="mt-2 mb-4 text-2xl 2xl:text-3xl font-bold tabular-nums">{value}</p>
      <div className={`mt-auto flex items-center justify-between gap-2 border-t ${line} pt-3 text-sm`}>
        <span className={`${muted} tabular-nums`}>{footLeft}</span>
        {footRight}
      </div>
    </div>
  );
}

// กล่องหัวข้อ: ชื่อกล่อง (ซ้าย) + ลิงก์/คำอธิบายเล็ก (ขวา) + เนื้อหา
function Panel({ title, aside, children, className = "" }: {
  title: string;
  aside?: React.ReactNode;    // เช่น ลิงก์ "ดูทั้งหมด ›" · ไม่มีก็ได้
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-card rounded-2xl shadow-card p-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

// ตัวอักษรแรกของชื่อ ใส่ในวงกลมหน้าชื่อช่าง: "สมชาย" → "ส"
function initial(name: string) {
  return name.trim().charAt(0);
}

// แดชบอร์ดโชว์ช่างแค่ 5 คนแรก ที่เหลือกด "ดูทั้งหมด" ไปหน้าช่าง
//   ไม่ทำกล่องเลื่อนในหน้า เพราะบนมือถือกล่องเลื่อนซ้อนในหน้าที่เลื่อนได้ ปัดแล้วงงว่าเลื่อนอะไร
//   ช่าง 10 คน → เห็น 5 คน + ปุ่ม "ดูช่างทั้งหมด 10 คน ›" · ช่าง 3 คน → เห็นครบ ไม่มีปุ่ม
const TECHNICIAN_VISIBLE_ROWS = 5;

// ============================================================
// บล็อก 2: หน้าแดชบอร์ด
//   โครงหน้า (คอม): การ์ดตัวเลข 4 ใบเต็มแถว → ซ้าย = กราฟรายได้ + ใบเสนอราคาล่าสุด · ขวา = รอจัดการ, แยกประเภท, ช่าง, สถานะงาน
//   iPad: กล่องขวาลงไปอยู่ล่าง วาง 2 คอลัมน์ · มือถือ: เรียงลงทีละกล่อง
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
  const revenueCurrent = money?.revenueCurrent ?? 0;
  const noData = revenueCurrent === 0 && salesCurrent === 0 && data.jobs.created === 0 && data.jobs.done === 0;
  const technicianOverflow = data.technicians.length > TECHNICIAN_VISIBLE_ROWS;
  // ช่างที่โชว์บนแดชบอร์ด (เรียงตามชื่อจาก lib/dashboard.ts) เช่น 10 คน → 5 คนแรก
  const visibleTechnicians = data.technicians.slice(0, TECHNICIAN_VISIBLE_ROWS);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-serif">ภาพรวมธุรกิจ</h2>
          <p className="text-sm text-muted-foreground">
            ข้อมูล ณ {thDate(new Date(), true)} · เข้าสู่ระบบเป็น{isOwner ? "เจ้าของร้าน" : "พนักงาน"}
          </p>
        </div>
        <nav className="flex gap-1.5" aria-label="ช่วงเวลา">
          {(Object.keys(RANGES) as Range[]).map((key) => (
            <Link key={key} href={`/admin?range=${key}`} aria-current={key === range ? "page" : undefined}
              className={`rounded-xl border px-4 py-2 text-base font-medium transition-colors ${key === range ? "border-primary bg-primary text-primary-foreground" : "border-soft-line bg-card text-muted-foreground hover:text-foreground"}`}>
              {RANGES[key].label}
            </Link>
          ))}
        </nav>
      </div>

      {/* UC 14 Alternate Flow */}
      {/*   พนักงาน: ไม่ได้ดึงเงิน (รายได้/ยอดขาย = 0) → noData ขึ้นกับงานอย่างเดียว = ช่วงนี้ไม่มีงานใหม่และงานเสร็จ */}
      {/* แถบเตี้ยบรรทัดเดียว (ไม่ใช้ EmptyState เพราะกล่องสูง ดูเหมือนช่องว่างรอใส่ของ) */}
      {noData && (
        <p className="rounded-xl border border-dashed border-soft-line bg-card px-4 py-2.5 text-center text-sm text-muted-foreground">
          ไม่พบข้อมูลในช่วงเวลานี้ ({R.current})
        </p>
      )}

      {/* การ์ดตัวเลข: มือถือ 1 คอลัมน์ · iPad 2 · คอม 4 (พนักงานเห็นแค่ 2 ใบเรื่องงาน) */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${money ? "xl:grid-cols-4" : ""}`}>
        {money && (
          <>
            <Kpi highlight icon={Banknote} label={`รายได้${R.current}`} value={baht(money.revenueCurrent)}
              footLeft={`${R.prev} ${baht(money.revenuePrevious)}`}
              footRight={<Growth onDark current={money.revenueCurrent} previous={money.revenuePrevious} />} />
            <Kpi icon={ShoppingBag} label={`ยอดขาย${R.current} (ก่อน VAT)`} value={baht(salesCurrent)}
              footLeft={`${R.prev} ${baht(salesPrevious)}`}
              footRight={<Growth current={salesCurrent} previous={salesPrevious} />} />
          </>
        )}
        <Kpi icon={ClipboardCheck} label={`งานที่เสร็จ${R.current}`} value={`${data.jobs.done} งาน`}
          footLeft={`งานใหม่ ${data.jobs.created} งาน`}
          footRight={<span className="text-muted-foreground">{R.prev} เสร็จ {data.jobs.donePrevious}</span>} />
        <Kpi icon={Timer} label="ระยะเวลาติดตั้งเฉลี่ย" value={duration(data.jobs.avgHours)}
          footLeft={`จากเริ่มงานถึงเสร็จ (${R.current})`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem] gap-4 items-start">
        {/* ---------- ซ้าย: กราฟ + ใบเสนอราคาล่าสุด ---------- */}
        <div className="space-y-4 min-w-0">
          {money && (
            <Panel title={`รายได้ ${money.trendLabel}`}>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">
                เงินที่ได้รับแล้วทั้งเงินสดและ QR ตามวันที่ชำระ
                {/* บอกว่าก่อนหน้านี้ไม่มีข้อมูลในระบบ กันเข้าใจผิดว่าร้านไม่มีรายได้ */}
                {range === "year" && money.dataSinceYear !== null && ` · ระบบเริ่มเก็บข้อมูลปี ${money.dataSinceYear + BUDDHIST_YEAR_OFFSET}`}
              </p>
              <BarChart data={points} unitLabel="รายได้" />
            </Panel>
          )}

          {/* แดชบอร์ดแสดงแค่ 5 ใบล่าสุด รายการทั้งหมด (แบ่งหน้า + ค้นหา) อยู่ในหน้าใบเสนอราคา */}
          <Panel title="ใบเสนอราคาล่าสุด"
            aside={<Link href="/admin/quotations" className="text-sm font-semibold text-primary hover:underline">ดูทั้งหมด ›</Link>}>
            {data.recentQuotations.length === 0 && (
              <p className="py-8 text-center text-base text-muted-foreground">ยังไม่มีข้อมูล</p>
            )}
            {data.recentQuotations.length > 0 && (
              <>
                {/* iPad + คอม: ตาราง กดทั้งแถวได้ */}
                <div className="hidden md:block overflow-x-auto mt-2">
                  <table className="w-full text-base">
                    <thead>
                      <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
                        <th className="py-3 pr-4 font-medium">เลขที่</th>
                        <th className="py-3 pr-4 font-medium">ลูกค้า</th>
                        <th className="py-3 pr-4 font-medium text-right">ยอดรวม</th>
                        <th className="py-3 pr-4 font-medium">วันที่</th>
                        <th className="py-3 font-medium">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentQuotations.map((quotation) => (
                        <ClickableRow key={quotation.quotation_id} href={`/admin/quotations/${quotation.quotation_id}`}>
                          <td className="py-4 pr-4 whitespace-nowrap tabular-nums">
                            <Link href={`/admin/quotations/${quotation.quotation_id}`} className="font-medium group-hover:text-primary group-hover:underline">
                              {quotation.serial ?? `#${quotation.quotation_id}`}
                            </Link>
                          </td>
                          <td className="py-4 pr-4">{quotation.customer}</td>
                          <td className="py-4 pr-4 text-right tabular-nums whitespace-nowrap">{baht(quotation.total)}</td>
                          <td className="py-4 pr-4 text-muted-foreground whitespace-nowrap">{thDate(quotation.created_at)}</td>
                          <td className="py-4"><QuotationStatus confirmed={quotation.confirmed} /></td>
                        </ClickableRow>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* มือถือ: การ์ดทีละใบ กดได้ทั้งใบ */}
                <div className="md:hidden mt-2">
                  {data.recentQuotations.map((quotation) => (
                    <Link key={quotation.quotation_id} href={`/admin/quotations/${quotation.quotation_id}`}
                      className="block border-b border-soft-line py-4 last:border-0 active:bg-row-hover">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium tabular-nums">{quotation.serial ?? `#${quotation.quotation_id}`}</span>
                        <QuotationStatus confirmed={quotation.confirmed} />
                      </div>
                      <p className="mt-1">{quotation.customer}</p>
                      <div className="mt-1 flex justify-between text-sm text-muted-foreground">
                        <span>{thDate(quotation.created_at)}</span>
                        <span className="font-semibold text-foreground tabular-nums">{baht(quotation.total)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </Panel>
        </div>

        {/* ---------- ขวา: รอจัดการ, แยกประเภท, ช่าง, สถานะงาน ---------- */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4">
          {/* งานที่ต้องทำต่อ อยู่บนสุด · กดแต่ละแถวไปหน้ารายการนั้น */}
          <Panel title="รอจัดการ">
            <ul className="mt-2">
              <li className="border-b border-soft-line">
                <Link href="/admin/estimates" className="flex items-center gap-3 py-3 hover:bg-row-hover rounded-lg">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Calculator size={18} /></span>
                  <span className="flex-1">
                    ใบประเมินรอติดต่อ
                    <span className="block text-sm text-muted-foreground">ลูกค้ารอนัดดูหน้างาน</span>
                  </span>
                  <WaitingCount count={data.estimatesWaiting} />
                </Link>
              </li>
              <li>
                <Link href="/admin/invoices" className="flex items-center gap-3 py-3 hover:bg-row-hover rounded-lg">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Receipt size={18} /></span>
                  <span className="flex-1">
                    ใบแจ้งหนี้รอชำระ
                    {/* มูลค่ารวม: เจ้าของร้านเท่านั้น · พนักงานเห็นแค่จำนวนใบ */}
                    {money && <span className="block text-sm text-muted-foreground tabular-nums">มูลค่า {baht(money.unpaidTotal)}</span>}
                  </span>
                  <WaitingCount count={data.unpaidCount} />
                </Link>
              </li>
            </ul>
          </Panel>

          {money && (
            <Panel title={`ยอดขายแยกประเภท (${R.current})`}>
              {salesCurrent === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">ไม่พบข้อมูลในช่วงเวลานี้</p>
              )}
              {/* แถบแนวนอนประเภทละแถว: ยาว = ขายได้มาก อ่านง่ายกว่าโดนัท และเพิ่มประเภทได้โดยไม่รก */}
              {salesCurrent > 0 && (
                <ul className="mt-3 space-y-4">
                  {salesByCategory.map((category) => {
                    const percent = (category.current / salesCurrent) * 100;
                    return (
                      <li key={category.category_id}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-2">
                          <span>{category.name}</span>
                          <span className="tabular-nums">
                            <b>{baht(category.current)}</b> <span className="text-sm text-muted-foreground">{percent.toFixed(0)}%</span>
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-4 border-t border-soft-line pt-3 text-sm text-muted-foreground">
                จากใบเสนอราคาที่ลูกค้ายืนยัน{R.current} · {R.prev} {baht(salesPrevious)}
              </p>
            </Panel>
          )}

          <Panel title={`ผลการทำงานของช่าง (${R.current})`}
            aside={<span className="text-sm text-muted-foreground">งานเสร็จ</span>}>
            {data.technicians.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีข้อมูล</p>
            )}
            <ul className="mt-2">
              {visibleTechnicians.map((technician) => (
                <li key={technician.technician_id} className="flex items-center gap-3 border-b border-soft-line py-3 last:border-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                    {initial(technician.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    {technician.name}
                    <span className="block text-sm text-muted-foreground">
                      เฉลี่ย {duration(technician.avgHours)} · นัดที่จะถึง {technician.upcoming} · เสร็จทั้งหมด {technician.doneAll}
                    </span>
                  </span>
                  <Pill color={technician.done > 0 ? "emerald" : "gray"}>{technician.done} งาน</Pill>
                </li>
              ))}
            </ul>
            {/* TODO: หน้า /admin/technicians ยังไม่ได้ทำ (เมนู "ช่างและตารางงาน" ใน Sidebar ชี้ไปที่เดียวกัน) */}
            {technicianOverflow && (
              <Link href="/admin/technicians"
                className="mt-2 block border-t border-soft-line pt-3 text-center text-base font-semibold text-primary hover:underline">
                ดูช่างทั้งหมด {data.technicians.length} คน ›
              </Link>
            )}
          </Panel>

          <Panel title="สถานะงานทั้งหมดตอนนี้">
            <ul className="mt-2">
              {Object.keys(JOB_STATUS).map((status) => {
                const [label, color] = JOB_STATUS[status];
                return (
                  <li key={status} className="flex items-center justify-between border-b border-soft-line py-3 last:border-0">
                    <Pill color={color}>{label}</Pill>
                    <b className="text-lg tabular-nums">{data.statusCount[status] ?? 0}</b>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}

// ============================================================
// บล็อก 3: ป้ายเล็กในหน้านี้
// ============================================================

// สถานะใบเสนอราคา: true → "ลูกค้ายืนยันแล้ว" เขียว · false → "รอลูกค้ายืนยัน" เหลือง
function QuotationStatus({ confirmed }: { confirmed: boolean }) {
  if (confirmed) return <Pill color="emerald">ลูกค้ายืนยันแล้ว</Pill>;
  return <Pill color="amber">รอลูกค้ายืนยัน</Pill>;
}

// จำนวนที่รอจัดการ: มีงานค้าง = กล่องเหลืองให้สะดุดตา · ไม่มี = เทา
//   3 → [3] เหลือง · 0 → [0] เทา
function WaitingCount({ count }: { count: number }) {
  const style = count > 0 ? "bg-amber-50 text-amber-700" : "bg-muted text-muted-foreground";
  return <span className={`min-w-11 rounded-xl px-2.5 py-1 text-center text-lg font-bold tabular-nums ${style}`}>{count}</span>;
}
