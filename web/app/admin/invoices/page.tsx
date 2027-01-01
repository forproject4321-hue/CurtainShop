// รายการใบแจ้งหนี้ (หน้าตาเดียวกับหน้าใบสัญญา) · แบบ: docs/design-mockups/cash-payment.png
import { baht, thDate } from "@/components/admin/ui";
import { InvoiceStatusPill } from "@/components/admin/InvoiceStatusPill";
import { FilterPills, ListCard, ListEmpty, ListHeader, listHref, ListTable, MobileList } from "@/components/admin/list-ui";
import { currentAdmin } from "@/lib/admin-auth";
import { DocumentsButton } from "./DocumentsButton";
import { InvoiceMenu } from "./InvoiceMenu";
import { IssueReceiptButton } from "./IssueReceiptButton";
import { ReceiveCashButton } from "./ReceiveCashButton";
import { prisma } from "@/lib/prisma";
import type { DocType } from "@/lib/flowaccount";
import type { QuotationDetails } from "@/lib/quotation";

// บล็อก 1: ข้อมูลของ 1 แถว

type InvoiceRow = {
  invoice_id: number;
  payment_id: number;      // การจ่ายที่สำเร็จ · ยังไม่จ่าย = 0
  serial: string;          // เลขที่จาก FlowAccount
  invoice_link: string;    // ลิงก์เปิดใบแจ้งหนี้ · ไม่มีใน FlowAccount = ""
  customer: string;
  type: string;            // deposit / balance
  status: string;          // ป้ายที่โชว์: waiting / overdue / paid (คิดจาก invoice + payment ไม่ใช่ค่าใน invoice.status)
  amount: number;
  pay_method: string;      // qr_code / cash · ยังไม่จ่าย = ""
  received_by: string;     // แอดมินที่รับเงินสด · จ่ายด้วย QR = ""
  due_date: Date;
  paid_at: Date | null;  // ยังไม่จ่าย = null
  tax_id: string;          // เลขผู้เสียภาษีของลูกค้า · ไม่ได้ให้ไว้ = ""
  needs_receipt: boolean;  // จ่ายแล้ว แต่ยังไม่ได้ออกใบเสร็จ
  tax_serial: string;      // เลขที่ใบกำกับภาษี · ยังไม่ออก = ""
  tax_link: string;        // ลิงก์เปิดใบกำกับภาษี
  receipt_serial: string;  // เลขที่ใบเสร็จ · ยังไม่ออก = ""
  receipt_link: string;    // ลิงก์เปิดใบเสร็จ
};

const TABS = ["all", "unpaid", "receipt", "paid"] as const;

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
        include: {
          admin: { select: { full_name: true } },       // ใครรับเงินสด
          tax_invoice: { select: { flowaccount_serial: true, flowaccount_record_id: true } },
          receipt: { select: { flowaccount_serial: true, flowaccount_record_id: true } }, // ไม่มี = ยังไม่ออกใบเสร็จ
        },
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

    const hasReceipt = Boolean(paidPayment?.receipt);
    // ใบแจ้งหนี้ที่ไม่มีใน FlowAccount ออกใบเสร็จต่อไม่ได้ (ข้อมูลทดสอบเก่า) → ไม่ต้องขึ้นปุ่ม
    const needsReceipt = paidPayment !== null && !hasReceipt && invoice.flowaccount_serial !== null;

    rows.push({
      invoice_id: invoice.invoice_id,
      payment_id: paidPayment?.payment_id ?? 0,
      serial: invoice.flowaccount_serial ?? `#${invoice.invoice_id}`,
      invoice_link: documentLink("billing-notes", invoice.flowaccount_record_id),
      customer: details.customer?.name ?? "",
      type: invoice.type,
      status: status,
      due_date: invoice.due_date,
      amount: Number(invoice.amount),               // Decimal → number
      paid_at: paidPayment?.paid_at ?? null,
      pay_method: paidPayment?.pay_method ?? "",
      received_by: paidPayment?.admin?.full_name ?? "",
      tax_id: String(details.customer?.tax_id ?? ""),
      needs_receipt: needsReceipt,
      tax_serial: paidPayment?.tax_invoice?.flowaccount_serial ?? "",
      tax_link: documentLink("tax-invoices", paidPayment?.tax_invoice?.flowaccount_record_id ?? null),
      receipt_serial: paidPayment?.receipt?.flowaccount_serial ?? "",
      receipt_link: documentLink("receipts", paidPayment?.receipt?.flowaccount_record_id ?? null),
    });
  }

  // ใบที่ตรงกับคำค้น (ไม่ได้ค้น = ทุกใบ) · ตัวเลขในแท็บนับจากใบที่ค้นเจอ
  const found = rows.filter((row) => matchesSearch(row, search));
  const unpaid = found.filter((row) => row.status !== "paid"); // รอชำระ + เกินกำหนด
  const paid = found.filter((row) => row.status === "paid");
  const receipt = found.filter((row) => row.needs_receipt);    // จ่ายแล้ว รอออกใบเสร็จ
  const list = { all: found, unpaid, receipt, paid }[tab];

  return (
    <ListCard>
      <ListHeader title="ใบแจ้งหนี้" sub={`ทั้งหมด ${rows.length} ใบ`}>
        {/* เปลี่ยนแท็บ: เก็บคำค้นไว้ */}
        <FilterPills
          active={tab}
          tabs={[
            { key: "all", label: "ทั้งหมด", count: found.length, href: listHref("/admin/invoices", { q: search }) },
            { key: "unpaid", label: "รอชำระ", count: unpaid.length, href: listHref("/admin/invoices", { tab: "unpaid", q: search }) },
            { key: "receipt", label: "รอออกใบเสร็จ", count: receipt.length, href: listHref("/admin/invoices", { tab: "receipt", q: search }) },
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
              <th className="py-3 pr-4 font-medium whitespace-nowrap">ชำระเมื่อ</th>
              <th className="py-3 pr-4 font-medium text-right">ยอด</th>
              <th className="py-3"><span className="sr-only">รับเงินและใบเสร็จ</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => (
              <tr key={row.invoice_id} className="border-b border-soft-line last:border-0">
                <td className="py-5 pr-4 whitespace-nowrap tabular-nums"><InvoiceNumber row={row} /></td>
                <td className="py-5 pr-4 font-semibold">{row.customer}</td>
                <td className="py-5 pr-4 whitespace-nowrap">{typeLabel(row.type)}</td>
                <td className="py-5 pr-4"><InvoiceStatusPill status={row.status} /></td>
                <td className="py-5 pr-4 whitespace-nowrap text-muted-foreground tabular-nums">{thDate(row.due_date)}</td>
                <td className="py-5 pr-4 whitespace-nowrap text-muted-foreground tabular-nums">{row.paid_at === null ? "-" : thDate(row.paid_at)}</td>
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
                <span className="text-sm text-muted-foreground tabular-nums"><InvoiceNumber row={row} /></span>
                <InvoiceStatusPill status={row.status} />
              </div>
              <div className="mt-1.5 mb-3 flex items-end justify-between gap-3">
                <div>
                  <p className="text-base font-semibold">{row.customer}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">{typeLabel(row.type)} {dateText(row)}</p>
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

// ลิงก์เปิดเอกสารใน FlowAccount (route เดิมที่ใช้กับใบเสนอราคา)
//   ("billing-notes", 123) → "/api/admin/flowaccount/billing-notes/123/link" · (..., null) → ""
function documentLink(docType: DocType, recordId: bigint | null): string {
  if (recordId === null) return "";
  return `/api/admin/flowaccount/${docType}/${recordId}/link`;
}

// เลขที่ใบแจ้งหนี้ กดแล้วเปิดใบในแท็บใหม่ (ไม่มีใบใน FlowAccount = ตัวหนังสือธรรมดา)
function InvoiceNumber({ row }: { row: InvoiceRow }) {
  if (row.invoice_link === "") return row.serial;
  return (
    <a href={row.invoice_link} target="_blank" rel="noopener noreferrer" title="เปิดดูใบแจ้งหนี้"
      className="inline-block py-1 underline decoration-border underline-offset-4 hover:text-primary hover:decoration-primary">
      {row.serial}
    </a>
  );
}

// ช่องท้ายแถว มีปุ่มหลักปุ่มเดียวตามขั้นของใบนั้น
//   ยังไม่จ่าย → รับเงินสด (+ เมนู ⋮) · จ่ายแล้ว → ออกใบเสร็จ · ออกแล้ว → ดูเอกสาร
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
  // lg:pr-12 = เว้นที่เท่าปุ่ม ⋮ ของแถวที่ยังไม่จ่าย ปุ่มทุกแถวจะได้ตรงแนวกัน
  if (row.needs_receipt) {
    return (
      <div className="lg:pr-12">
        <IssueReceiptButton
          paymentId={row.payment_id}
          serial={row.serial}
          customer={row.customer}
          taxId={row.tax_id}
          typeLabel={typeLabel(row.type)}
          amount={row.amount}
          paidDate={thDate(row.paid_at)}
          payMethod={payMethodText(row)}
        />
      </div>
    );
  }
  if (row.receipt_serial !== "") {
    return (
      <div className="lg:pr-12">
        <DocumentsButton
          serial={row.serial}
          customer={row.customer}
          amount={row.amount}
          paidDate={thDate(row.paid_at)}
          payMethod={payMethodText(row)}
          invoiceLink={row.invoice_link}
          taxSerial={row.tax_serial}
          taxLink={row.tax_link}
          receiptSerial={row.receipt_serial}
          receiptLink={row.receipt_link}
        />
      </div>
    );
  }
  return null; // ข้อมูลทดสอบเก่าที่ไม่มีใบใน FlowAccount
}

// วันที่ในการ์ดมือถือ: ยังไม่จ่าย → "ครบกำหนด 31 ธ.ค. 69" · จ่ายแล้ว → "ชำระเมื่อ 1 ม.ค. 70"
function dateText(row: InvoiceRow): string {
  if (row.paid_at === null) return `ครบกำหนด ${thDate(row.due_date)}`;
  return `ชำระเมื่อ ${thDate(row.paid_at)}`;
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
