import { NextResponse } from "next/server";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { prisma } from "@/lib/prisma";
import { contract as contractFlow, canTransition } from "@/lib/status-rules";
import { uploadFile } from "@/lib/r2";
import { MAX_UPLOAD_MB } from "@/lib/upload-rules";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: login-line
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: อ่าน id + ข้อความ → 404 / 400
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "กรุณาเลือกไฟล์" }, { status: 400 });
  }
  if (file.type !== "application/pdf") {
    return NextResponse.json({ error: "รับเฉพาะไฟล์ PDF" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
  return NextResponse.json({ error: `ไฟล์ต้องไม่เกิน ${MAX_UPLOAD_MB} MB` }, { status: 400 });
}
  
  try {
    // บล็อก 3: หาใบสัญญา + เช็กสถานะ → 404 / 409
    // กรองด้วย customer_id = ส่งไฟล์เข้าใบสัญญาของคนอื่นไม่ได้ (ไม่ใช่ของตัวเอง = ตอบ 404 เหมือนไม่มี)
    const contract = await prisma.contract.findFirst({
      where: {
        contract_id: Number(id),
        quotation: { price_estimate: { customer_id: c.customer_id } },
      },
    });
    if (!contract) return NextResponse.json({ error: "ไม่พบใบสัญญา" }, { status: 404 });
    if (!canTransition(contractFlow, contract.status, "signed")) {
    return NextResponse.json({ error: "ส่งใบสัญญานี้แล้ว รอร้านตรวจสอบ" }, { status: 409 });
    }
    //ตั้งชื่อไฟล์ และอัปโหลดเข้า R2
    const body = Buffer.from(await file.arrayBuffer());
    const url = await uploadFile(
      `contracts/q${contract.quotation_id}/signed-${Date.now()}.pdf`,
          body,
          file.type,                       // "application/pdf"
    );
    
    // บล็อก 4: ลูกค้าเซ็นแล้ว
    await prisma.contract.update({
      where: { contract_id: contract.contract_id },
      data: { signed_file_url:url, status: "signed", signed_at: new Date(), review_note: null}, 
    });
    //todo แจ้งเตือนแอดมิน
    return NextResponse.json({ signed_file_url: url });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}