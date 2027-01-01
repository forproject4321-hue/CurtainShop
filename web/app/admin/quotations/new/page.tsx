// ทำใบเสนอราคาจากใบประเมินราคา (Use Case 12): แอดมินแก้ขนาดหน้างานจริง แล้วบันทึก
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/admin/ui";
import { currentAdmin, verifySession } from "@/lib/admin-auth";
import { buyerSnapshot } from "@/lib/documents";
import { QuotationForm } from "./QuotationForm";
import {prisma} from "@/lib/prisma";


export default async function NewQuotation({ searchParams }: { searchParams: Promise<{ estimate_id?: string }> }) {
  await verifySession()
  const { estimate_id } = await searchParams;
  if (!estimate_id) notFound();

  const estimateId = Number(estimate_id);
  if (!Number.isInteger(estimateId)) notFound(); // เช่น ?estimate_id=abc

  const estimate = await prisma.price_estimate.findUnique({
    where: { estimate_id: Number(estimate_id) },
    include: {
       customer: {
        select:{
          full_name: true,
          display_name: true,
          phone: true,
          address: true,
          details: true,
        }
      }
    }
  })

  if (!estimate) notFound();
  
  const buyer = buyerSnapshot({ ...estimate, details: estimate.customer.display_name}, estimate.details);
  const company = buyer.contact_group === "company";

  const [items, admin] = await Promise.all([
    prisma.price_estimate_item.findMany({
      where: { estimate_id: Number(estimate_id) },
      orderBy: { item_id: "asc" },
      select: {
        item_id: true,
        product_id: true, // สินค้าของแถวนี้ (ส่งให้ API ตอนบันทึก)
        width: true,
        height: true,
        quantity: true,
        room_name: true, // ห้องที่ลูกค้ากรอกใน LIFF (โชว์อย่างเดียว)
        product: {
          select: {
            name: true,
            price_unit: true,
            base_price: true,
          }
        }
      }
    }),
    currentAdmin(), // ผู้จัดทำ = แอดมินที่เข้าสู่ระบบ
  ])
   // แปลงรายการให้ตรงกับ type Item ของ QuotationForm (รางเป็นแถวจริงอยู่แล้ว ไม่ต้องเติม)
  const initialItems = items.map((item) => ({
    item_id: item.item_id,
    product_id: item.product_id,
    name: item.product.name,
    price_unit: item.product.price_unit,
    unit_price: Number(item.product.base_price),
    width: Number(item.width),
    height: Number(item.height),
    quantity: item.quantity,
    room_name: item.room_name,
  }));
  // ดึงรายการสินค้าปัจจุบันจากฐานข้อมูล (ใช้เลือกสินค้าใหม่แทนของเดิม)
  const productsRows = await prisma.product.findMany({
    select: {
      product_id: true,
      name: true,
      price_unit: true,
      base_price: true,
      image_url: true,
      catalog: {
        select: {
          name: true,
          category: { select: { name: true } },
        },
      },
    },
    
    orderBy: {
      name: "asc",
    },
  })
  // แปลงข้อมูลสินค้าให้ตรงกับ type Product ของ ProductPicker
  const products = productsRows.map((product) => ({
    product_id: product.product_id,
    name: product.name,
    price_unit: product.price_unit,
    unit_price: Number(product.base_price),
    image_url: product.image_url,
    catalog_name: product.catalog.name,
    category_name: product.catalog.category.name,
 }
));
  

  return (
    <>
      <PageHeader title="ทำใบเสนอราคา" sub={`จากใบประเมินราคา #${estimate.estimate_id} · กรอกขนาดที่วัดได้จริงจากหน้างาน`} />
      <Card title={company ? "ผู้ซื้อ (นิติบุคคล)" : "ข้อมูลลูกค้า"} size="lg">
        <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-base">
          <Info label={company ? "ชื่อบริษัท" : "ชื่อ-นามสกุล"} value={buyer.name || <span className="text-red-600">ยังไม่มี (ต้องกรอกก่อนออกเอกสาร)</span>} />
          <Info label={company ? "ผู้ติดต่อ" : "ชื่อ LINE"} value={company ? buyer.contact_person || "-" : estimate.customer.display_name} />
          <Info label="โทรศัพท์" value={buyer.phone || "-"} />
          <Info label="เลขผู้เสียภาษี" value={buyer.tax_id ? `${buyer.tax_id}${buyer.branch ? ` (${buyer.branch})` : ""}` : "-"} />
          <div className="col-span-2 lg:col-span-4"><Info label="ที่อยู่" value={[buyer.address, buyer.zip_code].filter(Boolean).join(" ") || "-"} /></div>
        </div>
      </Card>
    
      <QuotationForm
        mode={{ kind: "create", estimateId: estimate.estimate_id }}
        initialItems={initialItems}
        setCount={Number(estimate.set_count) || 1}
        adminName={admin?.full_name}
        products={products} 
      />
    </>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-lg font-medium">{value}</p>
    </div>
  );
}
