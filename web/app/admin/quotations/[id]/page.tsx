// รายละเอียดใบเสนอราคา
// ตัวหนังสือใหญ่ อ่านง่าย
import { notFound } from "next/navigation";
import { Info, MessageSquareWarning } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { lineTotal } from "@/lib/pricing";
import { ActionButton } from "@/components/admin/ActionButton";
import { DocLinks } from "@/components/admin/DocLinks";
import { CustomerCard, ItemTable, SummaryCard, type ItemRow } from "@/components/admin/DocDetail";
import { Pill } from "@/components/admin/list-ui";
import { baht, ButtonLink, Card, PageHeader, thDate } from "@/components/admin/ui";
import { verifySession } from "@/lib/admin-auth";


export default async function QuotationDetail({ params }: { params: Promise<{ id: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login (กันซ้ำเผื่อ proxy พลาด)
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound(); // เช่น /admin/quotations/abc

  // ใบเสนอราคา + แอดมินที่ทำ + รายการสินค้า + ใบแจ้งหนี้ + งาน (query เดียว)
  const quotation = await prisma.quotation.findUnique({
    where: { quotation_id: Number(id) },
    include: {
      admin: { select: { full_name: true } },
      quotation_item: {
        orderBy: { quotation_item_id: "asc" },
        include: { product: { select: { name: true, price_unit: true } } },
      },
      invoice: { select: { type: true } },
      job: { select: { status: true } },
    },
  });
  if (!quotation) notFound();
  const details = quotation.details as QuotationDetails;

  // รายการสินค้า แปลงให้แบน (Decimal → number)
  const items: ItemRow[] = [];
  for (const row of quotation.quotation_item) {
    items.push({
      id: row.quotation_item_id,
      name: row.product.name,
      price_unit: row.product.price_unit,
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      quantity: row.quantity,
      unit_price: Number(row.unit_price),
      room_name: row.room_name,
    });
  }

  const hasInvoice = (type: string) => quotation.invoice.some((i) => i.type === type);
  // ออกใบแจ้งหนี้: มัดจำหลังลูกค้ายืนยัน (Activity Diagram 3-4), คงเหลือหลังงานเสร็จสิ้น (Activity Diagram 3-5)
  const canDeposit = !!quotation.confirmed_at && !hasInvoice("deposit");
  const canBalance = hasInvoice("deposit") && !hasInvoice("balance") && ["completed", "closed"].includes(quotation.job?.status ?? "");

  const c = details.customer;
  // รายการเก็บเป็นยอดต่อ 1 ชุด ยอดรวม = รวมต่อชุด x ติดเหมือนกันกี่ชุด (ราคาร้านรวม VAT แล้ว)
  const roomSubTotal = items.reduce((s, i) => s + lineTotal(i, i.price_unit), 0);
  const rooms = Number(quotation.set_count) || 1; // ติดเหมือนกันกี่ชุด (quotation.set_count)
  const total = Number(quotation.total_amount);
  const deposit = Number(quotation.deposit_amount);
  // แก้ไขได้เฉพาะเมื่อลูกค้าแจ้งแก้ไขมา ก่อนลูกค้ายืนยันและก่อนออกใบแจ้งหนี้ (Use Case 15 Alternate Flow)
  const waiting = !quotation.confirmed_at && !quotation.invoice.length;
  const changeRequest = waiting ? details.change_request : null;

  return (
    <>
      <PageHeader title={`ใบเสนอราคา ${quotation.flowaccount_serial ?? `#${quotation.quotation_id}`}`}
        sub={`จัดทำโดย ${quotation.admin.full_name} · ${thDate(quotation.created_at)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <DocLinks docType="quotations" recordId={quotation.flowaccount_record_id === null ? null : String(quotation.flowaccount_record_id)} serial={quotation.flowaccount_serial} size="lg" />
          {/* สถานะของใบเสนอราคาเท่านั้น (quotation.confirmed_at) */}
          {quotation.confirmed_at
            ? <Pill color="emerald">ลูกค้ายืนยันแล้ว {thDate(quotation.confirmed_at)}</Pill>
            : <Pill color="amber">รอลูกค้ายืนยัน</Pill>}
          {details.revised_at && <Pill color="gray">แก้ไขล่าสุด {thDate(details.revised_at, true)}</Pill>}
        </div>
      </PageHeader>

      {/* ลูกค้าแจ้งว่าข้อมูลไม่ถูกต้อง -> แก้ไข แล้วให้ลูกค้าตรวจสอบอีกครั้ง (Activity Diagram 3-4) */}
      {changeRequest ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-5 py-4 shadow-card">
          <div className="flex items-start gap-3 text-base text-red-900">
            <MessageSquareWarning size={20} className="mt-0.5 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">ลูกค้าแจ้งแก้ไข {thDate(changeRequest.requested_at, true)}</p>
              <p>“{changeRequest.note}”</p>
            </div>
          </div>
          <ButtonLink href={`/admin/quotations/${quotation.quotation_id}/edit`} variant="outline">แก้ไขใบเสนอราคา</ButtonLink>
        </div>
      ) : waiting && (
        <div className="flex items-start gap-3 rounded-2xl bg-card px-5 py-4 text-base text-muted-foreground shadow-card">
          <Info size={20} className="mt-0.5 shrink-0 text-amber-600" />
          <p>รอลูกค้าตรวจสอบและยืนยันผ่าน LINE · แก้ไขได้เมื่อลูกค้าแจ้งว่าข้อมูลไม่ถูกต้องเท่านั้น</p>
        </div>
      )}

      {(canDeposit || canBalance) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4 shadow-card border-l-4 border-primary">
          <p className="text-base text-foreground font-semibold">
            {canDeposit ? `ลูกค้ายืนยันแล้ว · ออกใบแจ้งหนี้มัดจำ ${baht(deposit)}` : `งานเสร็จสิ้นแล้ว · ออกใบแจ้งหนี้ยอดคงเหลือ ${baht(total - deposit)}`}
          </p>
          <ActionButton url="/api/admin/invoices" size="lg"
            body={{ quotation_id: quotation.quotation_id, type: canDeposit ? "deposit" : "balance" }}
            label={canDeposit ? "ออกใบแจ้งหนี้มัดจำ" : "ออกใบแจ้งหนี้ยอดคงเหลือ"} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title={rooms > 1 ? `รายการสินค้าต่อ 1 ชุด (ติดเหมือนกัน ${rooms} ชุด)` : "รายการสินค้า"} className="lg:col-span-2" size="lg">
          <ItemTable items={items} />
        </Card>

        <div className="space-y-4">
          <CustomerCard name={c.name ?? ""} phone={c.phone} address={c.address} taxId={c.tax_id} projectName={details.project_name} />

          <SummaryCard title="สรุปยอดเงิน" total={total} sets={rooms} perSet={roomSubTotal} deposit={deposit} />
        </div>
      </div>

    </>
  );
}
