// รายละเอียดใบสัญญาซื้อขาย: ไฟล์ที่ร้านส่ง (file_url) เทียบกับไฟล์ที่ลูกค้าเซ็นกลับ (signed_file_url)
// ดัดแปลงจาก CurtainShop-mock: ดูสถานะจาก status แทนการเดาจากคอลัมน์ไฟล์
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, Info, MessageSquareWarning } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import { baht, Card, PageHeader, thDate } from "@/components/admin/ui";
import { ContractStatusPill } from "@/components/admin/ContractStatusPill";
import { RejectContractButton } from "./RejectContractButton";
import { ConfirmContractButton } from "./ConfirmContractButton";
import { IssueDepositInvoiceButton } from "./IssueDepositInvoiceButton";
import { verifySession } from "@/lib/admin-auth";

// บล็อก 1: หน้ารายละเอียด

export default async function ContractDetail({ params }: { params: Promise<{ id: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound(); // เช่น /admin/contracts/abc

  // ใบสัญญา + ใบเสนอราคาที่ผูกอยู่ (เอาเลขที่กับชื่อลูกค้า)
  const contract = await prisma.contract.findUnique({
    where: { contract_id: Number(id) },
    include: {
      quotation: {
        select: {
          flowaccount_serial: true,
          details: true,
          deposit_amount: true, // ยอดในหน้าต่างออกใบแจ้งหนี้มัดจำ
          invoice: { where: { type: "deposit" }, select: { flowaccount_serial: true } }, // ออกมัดจำไปแล้วหรือยัง
        },
      },
    },
  });
  if (!contract) notFound();
  const details = contract.quotation.details as QuotationDetails;
  const customer = details.customer?.name ?? "";
  // ใบแจ้งหนี้มัดจำที่ออกแล้ว · ยังไม่ออก = undefined (แสดงปุ่มออกใบแจ้งหนี้)
  const depositInvoice = contract.quotation.invoice[0];

  return (
    <>
      <PageHeader title={`ใบสัญญา #${contract.contract_id}`} sub={`${customer} · ส่งเมื่อ ${thDate(contract.created_at, true)}`}>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/admin/quotations/${contract.quotation_id}`} className="text-base text-primary underline">
            ใบเสนอราคา {contract.quotation.flowaccount_serial ?? `#${contract.quotation_id}`}
          </Link>
          <ContractStatusPill status={contract.status} />
        </div>
      </PageHeader>

      {/* ลูกค้าส่งไฟล์ที่เซ็นแล้ว → ร้านต้องตรวจ (สีเหลือง = ร้านต้องทำ เหมือนป้าย) */}
      {contract.status === "signed" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-5 py-4 shadow-card">
          <div className="flex items-start gap-3 text-base text-amber-900">
            <Info size={20} className="mt-0.5 shrink-0 text-amber-600" />
            <p>
              ลูกค้าส่งใบสัญญาที่เซ็นแล้ว{contract.signed_at && ` เมื่อ ${thDate(contract.signed_at, true)}`} · ตรวจไฟล์ทั้ง 2 ฝั่งให้ตรงกัน แล้วเลือกผลตรวจ
            </p>
          </div>
          {/* ผลตรวจ: ไม่ผ่าน (ส่งกลับให้เซ็นใหม่) / ผ่าน (ยืนยัน)
              มือถือเรียงลงมา "ผ่าน" อยู่บน (flex-col-reverse) · จอใหญ่เรียงซ้ายไปขวา "ผ่าน" อยู่ขวา */}
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
            <RejectContractButton contractId={contract.contract_id} />
            <ConfirmContractButton contractId={contract.contract_id} />
          </div>
        </div>
      )}

      {/* ร้านยืนยันแล้ว → บอกขั้นต่อไป + ปุ่มออกใบแจ้งหนี้มัดจำ (ออกแล้ว = บอกเลขที่แทนปุ่ม) */}
      {contract.status === "accepted" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-5 py-4 shadow-card">
          <div className="flex items-start gap-3 text-base text-emerald-900">
            <CircleCheck size={20} className="mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">ผ่าน · ยืนยันใบสัญญาแล้ว</p>
              {depositInvoice ? (
                <p>ออกใบแจ้งหนี้มัดจำแล้ว{depositInvoice.flowaccount_serial && ` · ${depositInvoice.flowaccount_serial}`} · รอลูกค้าชำระ</p>
              ) : (
                <p>แจ้งลูกค้าทาง LINE แล้ว · ขั้นต่อไป ออกใบแจ้งหนี้มัดจำ</p>
              )}
            </div>
          </div>
          {!depositInvoice && (
            <IssueDepositInvoiceButton quotationId={contract.quotation_id} depositText={baht(Number(contract.quotation.deposit_amount))} />
          )}
        </div>
      )}

      {/* แอดมินตีกลับ → มีข้อความที่ให้ลูกค้าแก้ รอลูกค้าส่งใหม่ */}
      {contract.status === "pending" && contract.review_note && (
        <div className="flex items-start gap-3 rounded-2xl bg-card px-5 py-4 text-base shadow-card">
          <MessageSquareWarning size={20} className="mt-0.5 shrink-0 text-blue-600" />
          <div>
            <p className="font-semibold">ส่งให้ลูกค้าแก้ไข · รอลูกค้าส่งใหม่</p>
            <p className="text-muted-foreground">“{contract.review_note}”</p>
          </div>
        </div>
      )}

      {/* ไฟล์ร้าน (ซ้าย) เทียบไฟล์ลูกค้า (ขวา) · มือถือ/iPad ตั้ง เรียงบนลงล่าง */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FileCard title="ไฟล์ที่ร้านส่ง" url={contract.file_url} />
        {contract.signed_file_url ? (
          <FileCard title="ไฟล์ที่ลูกค้าเซ็นกลับ" url={contract.signed_file_url} />
        ) : (
          <Card title="ไฟล์ที่ลูกค้าเซ็นกลับ" size="lg">
            <p className="px-5 pb-5 text-base text-muted-foreground">ลูกค้ายังไม่ได้ส่งไฟล์</p>
          </Card>
        )}
      </div>
    </>
  );
}

// บล็อก 2: การ์ดแสดงไฟล์

// PDF → เปิดดูในหน้าเลย · รูป (jpg/png ที่ลูกค้าถ่ายส่งมา) → แสดงเป็นรูป
//   ทั้งสองแบบสูง 70vh เท่ากัน การ์ดซ้าย-ขวาจะได้เท่ากัน (รูปยาวกว่ากรอบ = ย่อลงให้พอดี ไม่ตัด)
//   "https://.../shop-1.pdf" → iframe · "https://.../signed-1.jpg" → img
function FileCard({ title, url }: { title: string; url: string }) {
  const isPdf = url.toLowerCase().endsWith(".pdf");
  return (
    <Card title={title} size="lg">
      <div className="space-y-3 px-5 pb-5">
        {isPdf ? (
          <iframe src={url} title={title} className="h-[70vh] w-full rounded-xl border border-soft-line" />
        ) : (
          // ไฟล์มาจากที่เก็บไฟล์ภายนอก ไม่ผ่าน next/image
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={title} className="h-[70vh] w-full rounded-xl border border-soft-line bg-muted object-contain" />
        )}
        <a href={url} target="_blank" rel="noreferrer" className="text-base text-primary underline">
          เปิดในแท็บใหม่ / ดาวน์โหลด
        </a>
      </div>
    </Card>
  );
}
