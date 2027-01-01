// รายละเอียดใบเสนอราคา
// ตัวหนังสือใหญ่ อ่านง่าย
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, FileSignature, Info, MessageSquareWarning, Pencil } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { lineTotal } from "@/lib/pricing";
import { ActionButton } from "@/components/admin/ActionButton";
import { DocLinks } from "@/components/admin/DocLinks";
import { CustomerCard, ItemTable, SummaryCard, type ItemRow } from "@/components/admin/DocDetail";
import { Pill } from "@/components/admin/list-ui";
import { baht, Card, PageHeader, thDate } from "@/components/admin/ui";
import { ContractStatusPill } from "@/components/admin/ContractStatusPill";
import { SendContractButton } from "./SendContractButton";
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
      price_estimate: { select: { customer: { select: { display_name: true } } } }, // ชื่อ LINE ของลูกค้า
      quotation_item: {
        orderBy: { quotation_item_id: "asc" },
        include: { product: { select: { name: true, price_unit: true } } },
      },
      invoice: { select: { type: true } },
      job: { select: { status: true } },
      contract: { select: { contract_id: true, status: true } },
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
  // ออกใบแจ้งหนี้คงเหลือหลังงานเสร็จสิ้น (Activity Diagram 3-5)
  const canBalance = hasInvoice("deposit") && !hasInvoice("balance") && ["completed", "closed"].includes(quotation.job?.status ?? "");

  const c = details.customer;
  // รายการเก็บเป็นยอดต่อ 1 ชุด ยอดรวม = รวมต่อชุด x ติดเหมือนกันกี่ชุด (ราคาร้านรวม VAT แล้ว)
  const roomSubTotal = items.reduce((s, i) => s + lineTotal(i, i.price_unit), 0);
  const rooms = Number(quotation.set_count) || 1; // ติดเหมือนกันกี่ชุด (quotation.set_count)
  const total = Number(quotation.total_amount);
  const deposit = Number(quotation.deposit_amount);
  // แก้ไขได้เฉพาะเมื่อลูกค้าแจ้งแก้ไขมา ก่อนลูกค้ายืนยันและก่อนออกใบแจ้งหนี้ (Use Case 15 Alternate Flow)
  const waiting = !quotation.confirmed_at && !quotation.invoice.length;
  // ข้อความที่ลูกค้าแจ้งแก้ · ไม่มีเรื่องค้าง = null
  let changeNote: string | null = null;
  if (waiting && quotation.status === "changes_requested") {
    changeNote = quotation.change_request_note;
  }

  return (
    <>
      <PageHeader title={`ใบเสนอราคา ${quotation.flowaccount_serial ?? `#${quotation.quotation_id}`}`}
        sub={`จัดทำโดย ${quotation.admin.full_name} · ${thDate(quotation.created_at)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <DocLinks docType="quotations" recordId={quotation.flowaccount_record_id === null ? null : String(quotation.flowaccount_record_id)} serial={quotation.flowaccount_serial} size="lg" />
          {/* สถานะใบเสนอราคา ดูจาก status (สีเดียวกับหน้ารายการ) */}
          {quotation.status === "pending" && <Pill color="blue">รอลูกค้าอนุมัติ</Pill>}
          {quotation.status === "changes_requested" && <Pill color="amber">รอแก้ไข</Pill>}
          {quotation.status === "accepted" && <Pill color="emerald">ลูกค้าอนุมัติแล้ว {thDate(quotation.confirmed_at)}</Pill>}
          {quotation.status === "rejected" && <Pill color="red">ลูกค้าไม่อนุมัติ</Pill>}
        </div>
      </PageHeader>

      {/* ลูกค้าแจ้งว่าข้อมูลไม่ถูกต้อง -> แก้ไข แล้วให้ลูกค้าตรวจสอบอีกครั้ง (Activity Diagram 3-4) */}
      {changeNote ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-5 py-4 shadow-card">
          <div className="flex items-start gap-3 text-base text-amber-900">
            <MessageSquareWarning size={20} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">ลูกค้าแจ้งแก้ไข</p>
              <p>“{changeNote}”</p>
            </div>
          </div>
          {/* ปุ่มไอคอนดินสอ สีเหลืองเข้ากับกล่อง · aria-label ให้โปรแกรมอ่านจอรู้ว่าปุ่มอะไร */}
          <Link
            href={`/admin/quotations/${quotation.quotation_id}/edit`}
            aria-label="แก้ไขใบเสนอราคา"
            title="แก้ไขใบเสนอราคา"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700 hover:bg-amber-200"
          >
            <Pencil size={20} />
          </Link>
        </div>
      ) : waiting && (
        <div className="flex items-start gap-3 rounded-2xl bg-card px-5 py-4 text-base text-muted-foreground shadow-card">
          <Info size={20} className="mt-0.5 shrink-0 text-amber-600" />
          <p>รอลูกค้าตรวจสอบและยืนยันผ่าน LINE · แก้ไขได้เมื่อลูกค้าแจ้งว่าข้อมูลไม่ถูกต้องเท่านั้น</p>
        </div>
      )}

      {/* ลูกค้าอนุมัติแล้ว ยังไม่มีใบสัญญา → ร้านส่งใบสัญญาต่อ (Use Case 15 ข้อ 3) */}
      {quotation.status === "accepted" && !quotation.contract && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-5 py-4 shadow-card">
          <div className="flex items-start gap-3 text-base text-emerald-900">
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">ลูกค้าอนุมัติแล้ว{quotation.confirmed_at && ` · ${thDate(quotation.confirmed_at)}`}</p>
              <p>ขั้นต่อไป: ส่งใบสัญญาให้ลูกค้าเซ็น</p>
            </div>
          </div>
          <SendContractButton quotationId={quotation.quotation_id} />
        </div>
      )}

      {/* ส่งใบสัญญาแล้ว → บอกสถานะ + ลิงก์ไปหน้าใบสัญญา */}
      {quotation.contract && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4 shadow-card">
          <div className="flex items-center gap-3 text-base">
            <FileSignature size={20} className="shrink-0 text-primary" />
            <p className="font-semibold">ส่งใบสัญญาแล้ว</p>
            <ContractStatusPill status={quotation.contract.status} />
          </div>
          <Link href={`/admin/contracts/${quotation.contract.contract_id}`} className="text-base text-primary underline">
            ดูใบสัญญา
          </Link>
        </div>
      )}

      {canBalance && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4 shadow-card border-l-4 border-primary">
          <p className="text-base text-foreground font-semibold">
            {`งานเสร็จสิ้นแล้ว · ออกใบแจ้งหนี้ยอดคงเหลือ ${baht(total - deposit)}`}
          </p>
          <ActionButton url="/api/admin/invoices" size="lg"
            body={{ quotation_id: quotation.quotation_id, type: "balance" }}
            label="ออกใบแจ้งหนี้ยอดคงเหลือ" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title={rooms > 1 ? `รายการสินค้าต่อ 1 ชุด (ติดเหมือนกัน ${rooms} ชุด)` : "รายการสินค้า"} className="lg:col-span-2" size="lg">
          <ItemTable items={items} />
        </Card>

        <div className="space-y-4">
          <CustomerCard name={c.name ?? ""} lineName={quotation.price_estimate.customer.display_name} phone={c.phone}
            address={`${c.address ?? ""} ${c.zip_code ?? ""}`.trim()} taxId={c.tax_id} projectName={details.project_name} />

          <SummaryCard title="สรุปยอดเงิน" total={total} sets={rooms} perSet={roomSubTotal} deposit={deposit} />
        </div>
      </div>

    </>
  );
}
