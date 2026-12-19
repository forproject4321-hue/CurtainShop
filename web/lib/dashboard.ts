// ข้อมูลหน้าแดชบอร์ดภาพรวมธุรกิจ (Use Case 14, ขอบเขต 1.3.11) ดึงด้วย Prisma แล้วคำนวณใน TypeScript
//   รายได้     = เงินที่รับแล้ว (payment.status = paid) นับตามวันที่ชำระ
//   ยอดขาย     = ใบเสนอราคาที่ลูกค้ายืนยันแล้ว (ก่อน VAT) แยกตามหมวดหมู่สินค้า (1.3.11.1)
//   งาน / ช่าง = งานที่เสร็จ + ระยะเวลาติดตั้งเฉลี่ย (started_at → completed_at) ต่อช่าง (1.3.11.2)
//   ช่วงปัจจุบันเทียบกับช่วงก่อนหน้า เพื่อดูแนวโน้มการเติบโต (UC 14 ข้อ 3)
// ทำไมคำนวณใน TypeScript ไม่ใช้ SQL ล้วน: ยอดขายต้องใช้สูตรราคาจาก lib/pricing.ts ตัวเดียวกับใบเสนอราคา
//   (ร้านมีข้อมูลไม่มาก ดึงมาคำนวณเองไม่ช้า)
import "server-only";
import { prisma } from "@/lib/prisma";
import { lineTotal } from "@/lib/pricing";
import { splitVat } from "@/lib/documents";

// ============================================================
// บล็อก 1: ช่วงเวลา (รายวัน / รายเดือน / รายปี)
// ============================================================
// points = จำนวนแท่งในกราฟรายได้ (ไม่ได้กำหนดในเล่ม เลือกให้อ่านง่าย)
//   รายวัน 14   = 2 สัปดาห์ เทียบวันเดียวกันของสัปดาห์ก่อนได้
//   รายเดือน 12 = ครบ 1 ปี เห็นฤดูกาล
//   รายปี       = ไม่ตายตัว ดู yearPoints (เริ่มจากปีแรกที่ระบบมีข้อมูล)
export const RANGES = {
  day: { label: "รายวัน", points: 14, unit: "วัน", current: "วันนี้", prev: "เมื่อวาน" },
  month: { label: "รายเดือน", points: 12, unit: "เดือน", current: "เดือนนี้", prev: "เดือนก่อน" },
  year: { label: "รายปี", points: 10, unit: "ปี", current: "ปีนี้", prev: "ปีก่อน" }, // 10 = เพดาน
} as const;
export type Range = keyof typeof RANGES;

// รายปีแสดงอย่างน้อย 2 แท่ง (ปีนี้ + ปีก่อน) ให้มีช่องเทียบเสมอ
const YEAR_MIN_POINTS = 2;

// ร้านอยู่ไทย: นับวัน/เดือน/ปี ตามเวลาไทยเสมอ (เซิร์ฟเวอร์ Vercel ใช้เวลา UTC)
const SHOP_TIMEZONE = "Asia/Bangkok";
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// วันที่ตามเวลาไทย เป็นข้อความ "YYYY-MM-DD"
//   2026-12-08T20:00:00Z → "2026-12-09" (ไทยเร็วกว่า UTC 7 ชม.)
function bangkokDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

// ช่อง (bucket) ที่วันนั้นตกอยู่ ตามช่วงที่เลือก
//   ("2026-12-09", "day")   → "2026-12-09"
//   ("2026-12-09", "month") → "2026-12-01"
//   ("2026-12-09", "year")  → "2026-01-01"
function bucketOf(dateKey: string, range: Range): string {
  if (range === "month") return `${dateKey.slice(0, 7)}-01`;
  if (range === "year") return `${dateKey.slice(0, 4)}-01-01`;
  return dateKey;
}

// ช่องย้อนหลังจากช่องปัจจุบัน เรียงเก่า → ใหม่ (ช่องสุดท้าย = ปัจจุบัน)
//   ("2026-12-09", "month", 3) → ["2026-10-01", "2026-11-01", "2026-12-01"]
function lastBuckets(todayKey: string, range: Range, count: number): string[] {
  const [year, month, day] = todayKey.split("-").map(Number);
  const keys: string[] = [];
  for (let back = count - 1; back >= 0; back--) {
    let utc: number;
    if (range === "day") utc = Date.UTC(year, month - 1, day - back);
    else if (range === "month") utc = Date.UTC(year, month - 1 - back, 1);
    else utc = Date.UTC(year - back, 0, 1);
    keys.push(new Date(utc).toISOString().slice(0, 10));
  }
  return keys;
}

// ปีแรก (ค.ศ.) ที่ระบบมีข้อมูล ดูจากเงินที่รับ ใบเสนอราคาที่ยืนยัน และงาน (ยังไม่มีข้อมูลเลย = null)
//   ก่อนปีนี้ไม่ใช่ร้านไม่มีรายได้ แต่ระบบยังไม่ได้เก็บ จึงไม่ควรแสดงเป็น ฿0
async function firstDataYear(): Promise<number | null> {
  const [payment, quotation, job] = await Promise.all([
    prisma.payment.aggregate({ where: { status: "paid" }, _min: { paid_at: true } }),
    prisma.quotation.aggregate({ _min: { confirmed_at: true } }),
    prisma.job.aggregate({ _min: { created_at: true } }),
  ]);
  const dates = [payment._min.paid_at, quotation._min.confirmed_at, job._min.created_at];
  const years: number[] = [];
  for (const date of dates) {
    if (date) years.push(Number(bangkokDate(date).slice(0, 4)));
  }
  if (years.length === 0) return null;
  return Math.min(...years);
}

// จำนวนแท่งของรายปี: ตั้งแต่ปีแรกที่มีข้อมูลถึงปีนี้ อย่างน้อย 2 ไม่เกิน 10
//   (ปีนี้ 2026, เริ่ม 2026) → 2 · (2026, 2023) → 4 · (2026, 2010) → 10 · (2026, ไม่มีข้อมูล) → 2
function yearPoints(thisYear: number, firstYear: number | null): number {
  const years = firstYear === null ? 1 : thisYear - firstYear + 1;
  return Math.min(Math.max(years, YEAR_MIN_POINTS), RANGES.year.points);
}

// ============================================================
// บล็อก 2: ชนิดข้อมูลที่ส่งให้หน้าแดชบอร์ด
// ============================================================
// ตัวเลขเงินของร้าน: เจ้าของร้านเห็นคนเดียว (RBAC) พนักงาน = null ทั้งก้อน
export type MoneyData = {
  trendLabel: string;                                    // หัวกราฟ เช่น "14 วันล่าสุด", "2 ปีล่าสุด"
  dataSinceYear: number | null;                          // ปีแรก (ค.ศ.) ที่ระบบมีข้อมูล ไม่มี = null
  trend: { key: string; value: number }[];               // รายได้ต่อช่อง เรียงเก่า → ใหม่
  revenueCurrent: number;                                // รายได้ช่วงปัจจุบัน
  revenuePrevious: number;                               // รายได้ช่วงก่อนหน้า
  salesByCategory: {
    category_id: number;
    name: string;                                        // ชื่อหมวด เช่น "ผ้าม่าน"
    current: number;                                     // ยอดขายช่วงปัจจุบัน (ก่อน VAT)
    previous: number;                                    // ยอดขายช่วงก่อนหน้า (ก่อน VAT)
  }[];
  unpaidTotal: number;                                   // ยอดรวมใบแจ้งหนี้ที่ยังไม่ได้ชำระ
};

export type DashboardData = {
  money: MoneyData | null;                               // พนักงาน = null (ไม่ได้ดึงจากฐานข้อมูลเลย)
  jobs: {
    created: number;                                     // งานใหม่ในช่วงนี้
    done: number;                                        // งานที่เสร็จในช่วงนี้
    donePrevious: number;                                // งานที่เสร็จช่วงก่อนหน้า
    avgHours: number | null;                             // เวลาติดตั้งเฉลี่ย (ชม.) ไม่มีงาน = null
  };
  technicians: {
    technician_id: number;
    name: string;
    done: number;                                        // งานที่เสร็จในช่วงนี้
    avgHours: number | null;                             // เวลาติดตั้งเฉลี่ยในช่วงนี้
    doneAll: number;                                     // งานที่เสร็จทั้งหมด
    upcoming: number;                                    // นัดที่ยังไม่ถึง
  }[];
  statusCount: Record<string, number>;                   // จำนวนงานตามสถานะ เช่น { pending: 3 }
  estimatesWaiting: number;                              // ใบประเมินที่ยังไม่ได้ติดต่อ
  unpaidCount: number;                                   // ใบแจ้งหนี้ที่ยังไม่ได้ชำระ (จำนวนใบ ไม่ใช่เงิน)
  recentQuotations: {
    quotation_id: number;
    serial: string | null;                               // เลขที่จาก FlowAccount (ยังไม่มี = null)
    customer: string;                                    // ชื่อลูกค้าบนเอกสาร
    total: number;
    created_at: Date;
    confirmed: boolean;                                  // ลูกค้ายืนยันแล้วหรือยัง
  }[];
};

// ชั่วโมงระหว่าง 2 เวลา: (09:00, 12:30) → 3.5
function hoursBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / HOUR_MS;
}

// ค่าเฉลี่ย ไม่มีข้อมูล = null: [2, 4] → 3 · [] → null
function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return sum / values.length;
}

// ============================================================
// บล็อก 3: ดึงข้อมูลและคำนวณ
// ============================================================
// includeMoney = ดึงตัวเลขเงินของร้านไหม (เจ้าของร้าน = true · พนักงาน = false)
//   false → ไม่ query รายได้ ยอดขาย ยอดค้างชำระ จากฐานข้อมูลเลย ไม่ใช่แค่ซ่อนในหน้าเว็บ
//   (ถ้าดึงมาแล้วแค่ซ่อน ตัวเลขยังอยู่ในข้อมูลที่ส่งไปเบราว์เซอร์ เปิด DevTools ก็เห็น)
export async function getDashboardData(range: Range, includeMoney: boolean, now: Date = new Date()): Promise<DashboardData> {
  const todayKey = bangkokDate(now);
  const dataSinceYear = includeMoney ? await firstDataYear() : null;
  let points: number = RANGES[range].points;
  if (range === "year") points = yearPoints(Number(todayKey.slice(0, 4)), dataSinceYear);
  const buckets = lastBuckets(todayKey, range, points);
  const currentKey = buckets[buckets.length - 1];
  const previousKey = buckets[buckets.length - 2];
  // ดึงย้อนจากช่องเก่าสุดเผื่อ 1 วัน (กันเรื่องเวลาไทย/UTC ต่างกัน 7 ชม.) แล้วค่อยคัดด้วยช่องอีกที
  const fetchFrom = new Date(new Date(buckets[0]).getTime() - DAY_MS);

  // ช่องของเวลานั้น: Date → "2026-12-01" (null = ไม่มีช่อง)
  function bucketOfTime(date: Date | null): string | null {
    if (date === null) return null;
    return bucketOf(bangkokDate(date), range);
  }

  // ใบแจ้งหนี้ที่ยังไม่มีการชำระสำเร็จเลย
  const unpaidWhere = { payment: { none: { status: "paid" } } };

  const [payments, categories, quotations, jobs, technicians, statusGroups, estimatesWaiting, unpaidCount, unpaidSum, recent] =
    await Promise.all([
      // รายได้: เงินที่รับแล้ว (เจ้าของร้านเท่านั้น)
      includeMoney
        ? prisma.payment.findMany({
          where: { status: "paid", paid_at: { gte: fetchFrom } },
          select: { amount: true, paid_at: true },
        })
        : [],
      prisma.category.findMany({ orderBy: { category_id: "asc" }, select: { category_id: true, name: true } }),
      // ยอดขาย: ใบเสนอราคาที่ลูกค้ายืนยันแล้ว พร้อมรายการสินค้าและหมวด (เจ้าของร้านเท่านั้น)
      !includeMoney ? [] : prisma.quotation.findMany({
        where: { confirmed_at: { gte: fetchFrom } },
        select: {
          confirmed_at: true,
          set_count: true,
          quotation_item: {
            select: {
              width: true,
              height: true,
              quantity: true,
              unit_price: true,
              product: { select: { price_unit: true, catalog: { select: { category_id: true } } } },
            },
          },
        },
      }),
      // งานที่สร้างหรือเสร็จในช่วงที่ดู
      prisma.job.findMany({
        where: { OR: [{ created_at: { gte: fetchFrom } }, { completed_at: { gte: fetchFrom } }] },
        select: { created_at: true, started_at: true, completed_at: true },
      }),
      // ช่าง + นัดทั้งหมด + งานของแต่ละนัด
      prisma.technician.findMany({
        orderBy: { name: "asc" },
        select: {
          technician_id: true,
          name: true,
          job_schedule: {
            select: {
              work_time: true,
              job: { select: { job_id: true, status: true, started_at: true, completed_at: true } },
            },
          },
        },
      }),
      prisma.job.groupBy({ by: ["status"], _count: { _all: true } }),
      // ใบประเมินรอติดต่อ: เงื่อนไขเดียวกับแท็บ "ยังไม่ได้ติดต่อ" ในหน้าใบประเมิน (lib/estimates.ts)
      //   ต้องยังไม่มีใบเสนอราคาด้วย ใบที่ทำใบเสนอราคาแล้วไม่ต้องติดต่อ แม้ is_contacted ยังเป็น false
      prisma.price_estimate.count({ where: { quotation: null, is_contacted: false } }),
      prisma.invoice.count({ where: unpaidWhere }),
      // ยอดเงินค้างชำระรวม (เจ้าของร้านเท่านั้น)
      includeMoney ? prisma.invoice.aggregate({ where: unpaidWhere, _sum: { amount: true } }) : null,
      prisma.quotation.findMany({
        orderBy: { created_at: "desc" },
        take: 5,
        select: { quotation_id: true, flowaccount_serial: true, total_amount: true, created_at: true, confirmed_at: true, details: true },
      }),
    ]);

  // --- รายได้ต่อช่อง ---
  const revenueByBucket = new Map<string, number>();
  for (const payment of payments) {
    const key = bucketOfTime(payment.paid_at);
    if (key === null) continue;
    revenueByBucket.set(key, (revenueByBucket.get(key) ?? 0) + Number(payment.amount));
  }
  // รายได้ทุกช่อง (ช่องที่ไม่มีเงินเข้า = 0) เช่น [{ key: "2026-11-01", value: 0 }, { key: "2026-12-01", value: 15000 }]
  const trend = buckets.map((key) => ({ key, value: revenueByBucket.get(key) ?? 0 }));

  // --- ยอดขายแยกหมวด (ก่อน VAT) ---
  const salesByCategory = categories.map((category) => ({ ...category, current: 0, previous: 0 }));
  for (const quotation of quotations) {
    const key = bucketOfTime(quotation.confirmed_at);
    if (key !== currentKey && key !== previousKey) continue;
    for (const item of quotation.quotation_item) {
      const line = {
        width: item.width === null ? null : Number(item.width),
        height: item.height === null ? null : Number(item.height),
        quantity: item.quantity,
        unit_price: Number(item.unit_price),
      };
      // ยอดของรายการนี้ × จำนวนห้อง (ทุกห้องใช้รายการเดียวกัน) สูตรเดียวกับใบเสนอราคา
      //   ราคาร้านรวม VAT แล้ว → แยก VAT ออก ให้ได้ยอดขายก่อน VAT
      const amount = splitVat(lineTotal(line, item.product.price_unit) * quotation.set_count).beforeVat;
      const category = salesByCategory.find((row) => row.category_id === item.product.catalog.category_id);
      if (!category) continue;
      if (key === currentKey) category.current += amount;
      else category.previous += amount;
    }
  }

  // --- งาน ---
  let created = 0;
  let done = 0;
  let donePrevious = 0;
  const doneHours: number[] = [];
  for (const job of jobs) {
    if (bucketOfTime(job.created_at) === currentKey) created++;
    const doneKey = bucketOfTime(job.completed_at);
    if (doneKey === currentKey) {
      done++;
      if (job.started_at && job.completed_at) doneHours.push(hoursBetween(job.started_at, job.completed_at));
    }
    if (doneKey === previousKey) donePrevious++;
  }

  // --- ช่าง --- (ช่างคนเดียวอาจมีหลายนัดในงานเดียว จึงนับงานด้วย job_id ไม่นับซ้ำ)
  const technicianRows = technicians.map((technician) => {
    const doneNow = new Map<number, number | null>();  // job_id → ชั่วโมงติดตั้ง
    const doneAll = new Set<number>();
    let upcoming = 0;
    for (const schedule of technician.job_schedule) {
      const job = schedule.job;
      if (schedule.work_time >= now) upcoming++;
      if (job.status === "completed" || job.status === "closed") doneAll.add(job.job_id);
      if (bucketOfTime(job.completed_at) === currentKey) {
        const hours = job.started_at && job.completed_at ? hoursBetween(job.started_at, job.completed_at) : null;
        doneNow.set(job.job_id, hours);
      }
    }
    const hoursList = [...doneNow.values()].filter((hours) => hours !== null);
    return {
      technician_id: technician.technician_id,
      name: technician.name,
      done: doneNow.size,
      avgHours: average(hoursList),
      doneAll: doneAll.size,
      upcoming,
    };
  });
  // งานเสร็จมากสุดขึ้นก่อน (เท่ากัน = เรียงตามชื่อ ซึ่งเรียงมาจาก query แล้ว)
  technicianRows.sort((a, b) => b.done - a.done);

  // --- สถานะงาน / งานค้าง / ใบเสนอราคาล่าสุด ---
  const statusCount: Record<string, number> = {};
  for (const group of statusGroups) statusCount[group.status] = group._count._all;

  const recentQuotations = recent.map((quotation) => {
    // ชื่อลูกค้าอยู่ใน details.customer.name (สำเนาข้อมูลลูกค้า ณ วันออกเอกสาร)
    const details = quotation.details as { customer?: { name?: string } };
    return {
      quotation_id: quotation.quotation_id,
      serial: quotation.flowaccount_serial,
      customer: details.customer?.name ?? "-",
      total: Number(quotation.total_amount),
      created_at: quotation.created_at,
      confirmed: quotation.confirmed_at !== null,
    };
  });

  let money: MoneyData | null = null;
  if (includeMoney) {
    money = {
      trendLabel: `${points} ${RANGES[range].unit}ล่าสุด`,
      dataSinceYear,
      trend,
      revenueCurrent: revenueByBucket.get(currentKey) ?? 0,
      revenuePrevious: revenueByBucket.get(previousKey) ?? 0,
      salesByCategory,
      unpaidTotal: Number(unpaidSum?._sum.amount ?? 0),
    };
  }

  return {
    money,
    jobs: { created, done, donePrevious, avgHours: average(doneHours) },
    technicians: technicianRows,
    statusCount,
    estimatesWaiting,
    unpaidCount,
    recentQuotations,
  };
}
