// แก้ไขใบเสนอราคา (Use Case 15 Alternate Flow, Activity Diagram 3-4)
//   ลูกค้าแจ้งว่าข้อมูลไม่ถูกต้อง -> แอดมินแก้ขนาด / จำนวนหน้าต่าง -> ส่งให้ลูกค้าตรวจสอบอีกครั้ง
//   แก้ได้เฉพาะเมื่อลูกค้าแจ้งแก้ไขมาแล้ว ก่อนลูกค้ายืนยันและก่อนออกใบแจ้งหนี้
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/admin/ui";
import { QuotationForm } from "../../new/QuotationForm";
import { prisma } from "@/lib/prisma";
import type { QuotationDetails } from "@/lib/quotation";
import type { EstimateBuyer } from "@/components/liff/BuyerInfo";
import { verifySession } from "@/lib/admin-auth";

export default async function EditQuotation({ params }: { params: Promise<{ id: string }> }) {
  await verifySession(); // ยังไม่ login → ไปหน้า login 
  const { id } = await params;
  const quotationId = Number(id);
  if (!Number.isInteger(quotationId)) notFound(); // เช่น /admin/quotations/abc/edit

  const quotation = await prisma.quotation.findUnique({
    where: { quotation_id: quotationId },
    include: {
      // จำนวนใบแจ้งหนี้ของใบนี้ (มีแล้ว = ล็อก แก้ไม่ได้)
      _count: {
        select: { invoice: true },
      },
    },
  });
  if (!quotation) notFound();

  const details = quotation.details as QuotationDetails;

  const title = `แก้ไขใบเสนอราคา ${quotation.flowaccount_serial ?? `#${quotation.quotation_id}`}`;
  const locked = quotation.confirmed_at ? "ลูกค้ายืนยันใบเสนอราคานี้แล้ว"
    : quotation._count.invoice > 0 ? "ออกใบแจ้งหนี้จากใบเสนอราคานี้แล้ว"
    : quotation.status !== "changes_requested" ? "ลูกค้ายังไม่ได้แจ้งแก้ไข"
    : null;
    
  if (locked) {
    return (
      <>
        <PageHeader title={title} />
        <Card size="lg">
          <div className="p-5 space-y-3 text-base">
            <p className="text-lg font-semibold">แก้ไขไม่ได้: {locked}</p>
            <Link href={`/admin/quotations/${id}`} className="text-primary underline">กลับไปหน้าใบเสนอราคา</Link>
          </div>
        </Card>
      </>
    );
  }

  // ราคาต่อหน่วยดึงจากสินค้าปัจจุบัน เหมือนตอนสร้าง (แอดมินแก้ไม่ได้)
  const items = await prisma.quotation_item.findMany({
    where: { quotation_id: quotationId },
    orderBy: { quotation_item_id: "asc" },
    select: {
      quotation_item_id: true,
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
        },
      },
    },
  });
  // แปลงรายการให้ตรงกับ type Item ของ QuotationForm
  // width / height ในใบเสนอราคาว่างได้ (สินค้าคิดเป็นชิ้น) → ต้องคงเป็น null ไม่ใช่ Number(null) = 0
  const initialItems = items.map((item) => ({
    item_id: item.quotation_item_id,
    product_id: item.product_id,
    name: item.product.name,
    price_unit: item.product.price_unit,
    unit_price: Number(item.product.base_price),
    width: item.width === null ? null : Number(item.width),
    height: item.height === null ? null : Number(item.height),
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
  }));

  // สำเนาลูกค้าในใบ → ค่าเริ่มต้นของฟอร์ม (ฟอร์มต้องการข้อความทุกช่อง ไม่มีค่า = "")
  //   ใบเก่าที่ไม่มี contact_group = บุคคลธรรมดา
  const customer = details.customer;
  const buyer: EstimateBuyer = {
    contact_group: customer.contact_group ?? "person",
    name: customer.name ?? "",
    contact_person: customer.contact_person ?? "",
    phone: customer.phone ?? "",
    address: customer.address ?? "",
    tax_id: customer.tax_id ?? "",
    branch: customer.branch ?? "",
    branch_name: customer.branch_name ?? "",
    email: customer.email ?? "",
    zip_code: customer.zip_code ?? "",
    want_tax_invoice: Boolean(details.want_tax_invoice ?? customer.want_tax_invoice),
  };

  return (
    <>
      <PageHeader title={title} sub={`ลูกค้า ${details.customer.name} · แก้ไขแล้วลูกค้าต้องตรวจสอบและยืนยันอีกครั้ง`} />
      <div className="bg-amber-50 border-2 border-amber-200 rounded-xl px-5 py-4 text-base text-amber-900">
        ลูกค้าแจ้งแก้ไข: “{quotation.change_request_note}”
      </div>
      <QuotationForm
        mode={{ kind: "edit", quotationId: quotation.quotation_id, projectName: details.project_name ?? "", buyer: buyer }}
        initialItems={initialItems}
        setCount={quotation.set_count} // อ่านจากคอลัมน์ ไม่อ่าน details (notes-admin-quotation ข้อ 2)
        products={products}
      />
    </>
  );
}
