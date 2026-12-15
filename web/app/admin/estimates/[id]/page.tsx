// รายละเอียดใบประเมินราคา (ดูอย่างเดียว) /admin/estimates/{estimate_id}
//   หน้าตาตาม docs/design-mockups/estimate-detail-link.png (ภาพที่ 2) โครงเดียวกับหน้ารายละเอียดใบเสนอราคา
//   ราคาต่อหน่วยในตาราง = ราคาสินค้าปัจจุบัน (price_estimate_item ไม่ได้เก็บราคา) ยอดรวมใช้ price_estimate.total_price
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { verifySession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { STAGE_STYLE, stageOf } from "@/lib/estimates";
import { buyerSnapshot } from "@/lib/documents";
import { CustomerCard, ItemTable, SummaryCard, type ItemRow } from "@/components/admin/DocDetail";
import { Badge, ButtonLink, Card, PageHeader, thDate } from "@/components/admin/ui";

export default async function EstimateDetail({ params }: { params: Promise<{ id: string }> }) {
  // บล็อก 1: ต้อง login + id ต้องเป็นตัวเลข
  await verifySession();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound(); // เช่น /admin/estimates/abc

  // บล็อก 2: ใบประเมิน + ลูกค้า + รายการสินค้า + ใบเสนอราคาที่ทำแล้ว (query เดียว)
  const estimate = await prisma.price_estimate.findUnique({
    where: { estimate_id: Number(id) },
    include: {
      customer: true,
      price_estimate_item: {
        orderBy: { item_id: "asc" },
        include: { product: { select: { name: true, price_unit: true, base_price: true } } },
      },
      quotation: { select: { quotation_id: true, flowaccount_serial: true } },
    },
  });
  if (!estimate) notFound();

  // บล็อก 3: เตรียมข้อมูลที่จะโชว์
  const stage = stageOf({ quotation_id: estimate.quotation?.quotation_id ?? null, is_contacted: estimate.is_contacted });
  const style = STAGE_STYLE[stage];
  const buyer = buyerSnapshot(estimate.customer, estimate.details); // ลูกค้าบนเอกสาร (เหมือนตอนทำใบเสนอราคา)

  // รายการสินค้า แปลงให้แบน (Decimal → number) ราคาต่อหน่วย = ราคาปัจจุบันของสินค้า
  const items: ItemRow[] = [];
  for (const row of estimate.price_estimate_item) {
    items.push({
      id: row.item_id,
      name: row.product.name,
      price_unit: row.product.price_unit,
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      quantity: row.quantity,
      unit_price: Number(row.product.base_price),
      room_name: row.room_name,
    });
  }

  const total = Number(estimate.total_price);   // ราคาประเมินตอนลูกค้าส่ง (รวม VAT แล้ว)
  const sets = estimate.set_count;

  return (
    <>
      {/* หัวหน้า: เลขใบ + เวลาส่ง + ป้ายขั้นตอน + ปุ่มของขั้นตอนนั้น (ไม่ทำแถบสีแยก ให้ดูเรียบ)
            ยังไม่ติดต่อ = ไม่มีปุ่ม (เปลี่ยนสถานะที่หน้ารายการ) */}
      <PageHeader title={`ใบประเมินราคา #${estimate.estimate_id}`} sub={`ลูกค้าส่งมาผ่าน LINE · ${thDate(estimate.created_at, true)}`}>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Badge color={style.color} size="lg">{style.label}</Badge>
          {stage === "contacted" && (
            <ButtonLink href={`/admin/quotations/new?estimate_id=${estimate.estimate_id}`}>
              ทำใบเสนอราคา <ChevronRight size={18} />
            </ButtonLink>
          )}
          {stage === "quoted" && (
            <ButtonLink href={`/admin/quotations/${estimate.quotation?.quotation_id}`} variant="outline">
              ดูใบเสนอราคา {estimate.quotation?.flowaccount_serial} <ChevronRight size={18} />
            </ButtonLink>
          )}
        </div>
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* รายการที่ลูกค้าเลือก */}
        <Card title={`รายการที่ลูกค้าเลือก (ต่อ 1 ชุด · ลูกค้ามี ${sets} ชุด)`} className="lg:col-span-2" size="lg">
          <ItemTable items={items} />
          <p className="px-5 py-4 text-sm text-muted-foreground">
            ขนาดที่ลูกค้ากรอกเอง · ราคาต่อหน่วยเป็นราคาสินค้าปัจจุบัน ถ้าร้านเปลี่ยนราคาภายหลัง รวมรายการอาจไม่ตรงกับราคาประเมิน
          </p>
        </Card>

        <div className="space-y-4">
          <CustomerCard name={buyer.name || estimate.customer.display_name} lineName={estimate.customer.display_name}
            phone={buyer.phone} address={`${buyer.address ?? ""} ${buyer.zip_code ?? ""}`.trim()} taxId={buyer.tax_id} />

          <SummaryCard title="ราคาประเมิน" total={total} sets={sets} />
        </div>
      </div>
    </>
  );
}
