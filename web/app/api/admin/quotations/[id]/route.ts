// PUT /api/admin/quotations/{quotation_id}   แก้ไขใบเสนอราคา เมื่อลูกค้าแจ้งว่าข้อมูลไม่ถูกต้อง (Use Case 15 Alternate Flow)
//   หน้าที่เรียก: app/admin/quotations/[id]/edit/page.tsx · body ดู updateQuotationSchema (lib/quotation-rules.ts)
//   แก้เสร็จ = ใบเดิมใน FA (เลขเดิม) เปลี่ยนตาม + สถานะกลับเป็น pending + ล้าง change_request_note → ลูกค้าตรวจและยืนยันใหม่ได้
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { updateQuotationSchema } from "@/lib/quotation-rules";
import { asObject, firstError } from "@/lib/buyer-rules";
import { flowAccount } from "@/lib/flowaccount";
import { faDoc } from "@/lib/documents";
import { faQuotationBody, priceFormItems, type QuotationDetails } from "@/lib/quotation";
import { quotation as quotationFlow, canTransition } from "@/lib/status-rules";
import { notifyQuotationRevised } from "@/lib/line";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id + ตรวจ body → 404 / 400
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
  const quotationId = Number(id);

  const result = updateQuotationSchema.safeParse(asObject(await req.json().catch(() => null)));
  if (!result.success) return NextResponse.json({ error: firstError(result) }, { status: 400 });
  const input = result.data;

  try {
    // บล็อก 3: หาใบ + เช็กสถานะ → 404 / 409
    const quotation = await prisma.quotation.findUnique({
      where: { quotation_id: quotationId },
      include: { _count: { select: { invoice: true } } },
    });
    if (!quotation) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    const oldDetails = quotation.details as QuotationDetails;
    if (quotation.confirmed_at !== null) {
      return NextResponse.json({ error: "ลูกค้ายืนยันใบเสนอราคาแล้ว แก้ไขไม่ได้" }, { status: 409 });
    }
    if (quotation._count.invoice > 0) {
      return NextResponse.json({ error: "ออกใบแจ้งหนี้แล้ว แก้ไขใบเสนอราคาไม่ได้" }, { status: 409 });
    }
    if (!canTransition(quotationFlow, quotation.status, "pending")) {
      return NextResponse.json({ error: "ลูกค้ายังไม่ได้แจ้งแก้ไข แก้ไขไม่ได้" }, { status: 409 });
    }
    if (quotation.flowaccount_record_id === null) {
      return NextResponse.json({ error: "ใบเสนอราคานี้ยังไม่มีใน FlowAccount" }, { status: 409 });
    }

    // บล็อก 4: คิดราคาใหม่ (ราคาจาก DB) → 400
    const priced = await priceFormItems(input.items, input.set_count);
    if (priced.error !== null) return NextResponse.json({ error: priced.error }, { status: 400 });

    // ลูกค้าบนเอกสารที่แก้แล้ว · ชื่อเดิม = ใช้ fa_contact_id เดิมต่อ
    //   เปลี่ยนชื่อ = ไม่ส่ง id: FA ล็อกชื่อกับรายชื่อไว้ ส่งชื่อใหม่ + id เดิม → "ContactId, ContactName and ContactCode is mismatch"
    //   เช่น "บริษัท หมี" → "บริษัท หมีน้อย" (ทดสอบกับ FA 15 ธ.ค. 2569)
    let faContactId = oldDetails.customer?.fa_contact_id ?? null;
    const oldName = (oldDetails.customer?.name ?? "").trim();
    if (input.customer.name.trim() !== oldName) {
      faContactId = null;
    }
    const customer = { ...input.customer, fa_contact_id: faContactId };
    const projectName = input.project_name.trim() || null;

    // บล็อก 5: แก้ใบเดิมใน FA ก่อน → 502 (FA ไม่รับ = ไม่บันทึกอะไรฝั่งเรา)
    const recordId = Number(quotation.flowaccount_record_id);
    const body = faQuotationBody({ recordId, customer, projectName, reference: `Q${quotationId}`, roomCount: input.set_count, ...priced });
    const fa = await flowAccount("PUT", `/quotations/${recordId}`, body).catch(() => null); // เน็ตหลุด = null
    if (fa === null || faDoc(fa) === null) {
      return NextResponse.json({ error: "แก้ไขใน FlowAccount ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 502 });
    }

    // บล็อก 6: บันทึกฝั่งเรา (update เดียว = transaction) → 200
    await prisma.quotation.update({
      where: { quotation_id: quotationId },
      data: {
        total_amount: priced.grandTotal,
        deposit_amount: priced.depositAmount,
        set_count: input.set_count,
        details: {
          ...oldDetails,
          project_name: projectName,
          want_tax_invoice: input.customer.want_tax_invoice,
          customer: customer,
        },
        status: "pending",          // แก้ตามที่แจ้งแล้ว → รอลูกค้าอนุมัติอีกครั้ง
        change_request_note: null, //ลบของเดิมทิ้ง
        // รายการสินค้า: ลบของเดิมทั้งหมด แล้วสร้างใหม่ตามฟอร์ม (เปลี่ยน / ลบ / เพิ่ม ครบในทีเดียว)
        quotation_item: { deleteMany: {}, create: priced.itemRows },
      },
    });

    // แจ้งลูกค้าทาง LINE
    await notifyQuotationRevised(quotationId, quotation.change_request_note); // note เดิมก่อนถูกล้าง (อ่านไว้ในบล็อก 3)
    
    return NextResponse.json({ quotation: { quotation_id: quotationId } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
