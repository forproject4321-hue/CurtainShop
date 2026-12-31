// รายการใบแจ้งหนี้ (หน้าตาเดียวกับหน้าใบสัญญา) · แบบ: docs/design-mockups/cash-payment.png
import { baht, thDate } from "@/components/admin/ui";
import { InvoiceStatusPill } from "@/components/admin/InvoiceStatusPill";
import { FilterPills, ListCard, ListEmpty, ListHeader, listHref, ListTable, MobileList } from "@/components/admin/list-ui";
import { currentAdmin } from "@/lib/admin-auth";
import { InvoiceMenu } from "./InvoiceMenu";
import { ReceiveCashButton } from "./ReceiveCashButton";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";

// บล็อก 1: ข้อมูลของ 1 แถว

type InvoiceRow = {
  invoice_id: number;
  serial: string;          // เลขที่จาก FlowAccount
  customer: string;
  type: string;            // deposit / balance
  status: string;          // ป้ายที่โชว์: waiting / overdue / paid (คิดจาก invoice + payment ไม่ใช่ค่าใน invoice.status)
  amount: number;
  pay_method: string;      // qr_code / cash · ยังไม่จ่าย = ""
  received_by: string;     // แอดมินที่รับเงินสด · จ่ายด้วย QR = ""
  due_date: Date;
  paid_at: Date | null;  // ยังไม่จ่าย = null
};

const TABS = ["all", "unpaid", "paid"] as const;

// บล็อก 2: หน้ารายการ

export default async function Invoices({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const admin = await currentAdmin(); // ยังไม่ login → ไปหน้า login
  const adminName = admin?.full_name ?? ""; // โชว์เป็น "ผู้รับเงิน" ในการ์ดรับชำระเงิน
  const { tab: tabParam, q: searchParam } = await searchParams;
  const search = (searchParam ?? "").trim();
  const tab = TABS.find((name) => name === tabParam) ?? "all";

  // ใบแจ้งหนี้ทั้งหมด ใหม่สุดก่อน + ชื่อลูกค้า + การจ่ายที่สำเร็จ
  const invoices = await prisma.invoice.findMany({
    orderBy: { invoice_id: "desc" },            // มากไปน้อย
    include: {
      quotation: { select: { details: true } }, // ชื่อลูกค้าอยู่ใน details
      payment: {
        where: { status: "paid" },              // เอาเฉพาะที่จ่ายสำเร็จ
        include: { admin: { select: { full_name: true } } },              // ใครรับเงินสด
      },
    },
  });

  // แปลงให้แบน 1 ใบ = 1 แถว
  const rows: InvoiceRow[] = [];
  for (const invoice of invoices) {
    const details = invoice.quotation.details as QuotationDetails;
    const paidPayment = invoice.payment[0] ?? null; // ยังไม่จ่าย = null

    let status = "waiting";
    if (paidPayment !== null) status = "paid";

    rows.push({
      invoice_id: invoice.invoice_id,
      serial: invoice.flowaccount_serial ?? `#${invoice.invoice_id}`,
      customer: details.customer?.name ?? "",
      type: invoice.type,
      status: status,
      due_date: invoice.due_date,
      amount: Number(invoice.amount),               // Decimal → number
      paid_at: paidPayment?.paid_at ?? null,
      pay_method: paidPayment?.pay_method ?? "",
      received_by: paidPayment?.admin?.full_name ?? "",
    });
  }

  // ใบที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกใบ) · ตัวเลขในแท็บนับจากใบที่ค้นเจอ
  const found = rows.filter((row) => matchesSearch(row, search));
  const unpaid = found.filter((row) => row.status !== "paid"); // รอชำระ + เกินกำหนด
  const paid = found.filter((row) => row.status === "paid");
  const list = { all: found, unpaid, paid }[tab];

  return (
    <ListCard>
      <ListHeader title="ใบแจ้งหนี้" sub={`ทั้งหมด ${rows.length} ใบ`}>
        {/* เปลี่ยนแท็บ: เก็บคำค้นไว้ */}
        <FilterPills
          active={tab}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length, href: listHref("/admin/invoices", { q: search }) },
            { key: "unpaid", label: "รอชำระ", count: unpaid.length, href: listHref("/admin/invoices", { tab: "unpaid", q: search }) },
            { key: "paid", label: "ชำระแล้ว", count: paid.length, href: listHref("/admin/invoices", { tab: "paid", q: search }) },
          ]}
        />
      </ListHeader>

      {list.length === 0 && (
        <ListEmpty>{search ? `ไม่พบใบแจ้งหนี้ที่ตรงกับ "${search}"` : "ไม่มีใบแจ้งหนี้ในหมวดนี้"}</ListEmpty>
      )}

      {/* ตาราง: iPad นอน (lg) ขึ้นไป · มือถือ + iPad ตั้ง ใช้การ์ดด้านล่าง */}
      {list.length > 0 && (
        <ListTable>
          <thead>
            <tr className="border-b border-soft-line text-left text-sm text-muted-foreground">
              <th className="py-3 pr-4 font-medium whitespace-nowrap">เลขที่</th>
              <th className="py-3 pr-4 font-medium">ลูกค้า</th>
              <th className="py-3 pr-4 font-medium">งวด</th>
              <th className="py-3 pr-4 font-medium">สถานะ</th>
              <th className="py-3 pr-4 font-medium whitespace-nowrap">ครบกำหนด</th>
              <th className="py-3 pr-4 font-medium text-right">ยอด</th>
              <th className="py-3"><span className="sr-only">รับเงิน</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              <tr key={row.invoice_id} className="border-b border-soft-line last:border-0">
                <td className="py-5 pr-4 whitespace-nowrap tabular-nums">{row.serial}</td>
                <td className="py-5 pr-4 font-semibold">{row.customer}</td>
                <td className="py-5 pr-4 whitespace-nowrap">{typeLabel(row.type)}</td>
                <td className="py-5 pr-4"><InvoiceStatusPill status={row.status} /></td>
                <td className="py-5 pr-4 whitespace-nowrap text-muted-foreground tabular-nums">{thDate(row.due_date)}</td>
                <td className="py-5 pr-4 text-right font-semibold whitespace-nowrap tabular-nums">{baht(row.amount)}</td>
                <td className="py-3 text-right"><PayCell row={row} adminName={adminName} /></td>
              </tr>
            ))}
          </tbody>
        </ListTable>
      )}

      {/* มือถือ + iPad ตั้ง: การ์ดทีละใบ */}
      {list.length > 0 && (
        <MobileList>
          {list.map((row) => (
            <div key={row.invoice_id} className="border-b border-soft-line py-4 last:border-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">{row.serial}</span>
                <InvoiceStatusPill status={row.status} />
              </div>
              <div className="mt-1.5 mb-3 flex items-end justify-between gap-3">
                <div>
                  <p className="text-base font-semibold">{row.customer}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">{typeLabel(row.type)} ครบกำหนด {thDate(row.due_date)}</p>
                </div>
                <p className="text-lg font-semibold whitespace-nowrap tabular-nums">{baht(row.amount)}</p>
              </div>
              <PayCell row={row} adminName={adminName} />
            </div>
          ))}
        </MobileList>
      )}
    </ListCard>
  );
}

// บล็อก 3: ชิ้นส่วนของหน้านี้

// ใบนี้ตรงกับคำค้นไหม: ค้นในเลขที่ใบ + ชื่อลูกค้า (ไม่สนตัวพิมพ์เล็กใหญ่)
//   ({ serial: "BL202612220003", customer: "มาลี ใจดี" }, "มาลี") → true
//   ({ serial: "BL202612220003", customer: "มาลี ใจดี" }, "bl2026") → true
//   (..., "") → true (ไม่ได้ค้น = ทุกใบผ่าน)
function matchesSearch(row: InvoiceRow, search: string): boolean {
  const keyword = search.toLowerCase();
  if (row.serial.toLowerCase().includes(keyword)) return true;
  return row.customer.toLowerCase().includes(keyword);
}

// ช่องท้ายแถว: ยังไม่จ่าย → ปุ่มรับเงินสด + เมนู ⋮ · จ่ายแล้ว → วันที่จ่าย + วิธีจ่าย
function PayCell({ row, adminName }: { row: InvoiceRow; adminName: string }) {
  if (row.paid_at === null) {
    return (
      <div className="flex items-center justify-end gap-1">
        <ReceiveCashButton
          serial={row.serial}
          customer={row.customer}
          typeLabel={typeLabel(row.type)}
          status={row.status}
          amount={row.amount}
          adminName={adminName}
          invoiceId={row.invoice_id}
        />
        <InvoiceMenu serial={row.serial} />
      </div>
    );
  }
  return (
    <div className="text-sm text-muted-foreground tabular-nums">
      <p>จ่ายเมื่อ {thDate(row.paid_at)}</p>
      <p>{payMethodText(row)}</p>
    </div>
  );
}

// "deposit" → "มัดจำ" · "balance" → "คงเหลือ"
function typeLabel(type: string): string {
  if (type === "deposit") return "มัดจำ";
  return "คงเหลือ";
}

// { pay_method: "qr_code" } → "QR พร้อมเพย์" · { pay_method: "cash", received_by: "สมหญิง" } → "เงินสด รับโดย สมหญิง"
function payMethodText(row: InvoiceRow): string {
  if (row.pay_method === "cash") return `เงินสด รับโดย ${row.received_by}`;
  return "QR พร้อมเพย์";
}
