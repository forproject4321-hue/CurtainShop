// POST /api/admin/contracts   แอดมินส่งใบสัญญาซื้อขาย (PDF ที่ร้านเซ็นแล้ว) ให้ลูกค้า (Use Case 15 ข้อ 3)
//   หน้าที่เรียก: app/admin/quotations/[id]/SendContractButton.tsx
//   body: multipart/form-data { quotation_id, file (PDF) }
//   ส่งได้เมื่อลูกค้าอนุมัติใบเสนอราคาแล้ว · ใบเสนอราคา 1 ใบมีใบสัญญาได้ 1 ฉบับ (contract.quotation_id @unique)
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { uploadFile } from "@/lib/r2";
import { notifyContractSent } from "@/lib/line";
import { MAX_UPLOAD_MB } from "@/lib/upload-rules";

export async function POST(req: Request) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: ตรวจค่าที่ส่งมา → 400
  const form = await req.formData().catch(() => null);
  const quotationId = Number(form?.get("quotation_id"));
  if (!form || !Number.isInteger(quotationId) || quotationId <= 0) {
    return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 400 });
  }
  const file = form.get("file");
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
    // บล็อก 3: หาใบเสนอราคา + เช็กว่าส่งได้ → 404 / 409
    const quotation = await prisma.quotation.findUnique({
      where: { quotation_id: quotationId },
      include: { contract: { select: { contract_id: true } } },
    });
    if (!quotation) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    if (quotation.status !== "accepted") {
      return NextResponse.json({ error: "ลูกค้ายังไม่อนุมัติใบเสนอราคา" }, { status: 409 });
    }
    if (quotation.contract) {
      return NextResponse.json({ error: "ใบเสนอราคานี้มีใบสัญญาแล้ว" }, { status: 409 });
    }

    // บล็อก 4: อัปโหลดไฟล์ขึ้น R2 แล้วบันทึกใบสัญญา (status เริ่มที่ pending = รอลูกค้าเซ็น)
    //   ชื่อไฟล์มีเวลาต่อท้าย = ไฟล์ใหม่ทุกครั้ง ไม่ทับไฟล์เดิม
    const body = Buffer.from(await file.arrayBuffer());
    const url = await uploadFile(`contracts/q${quotationId}/shop-${Date.now()}.pdf`, body, file.type);
    const contract = await prisma.contract.create({
      data: { quotation_id: quotationId, file_url: url },
    });

    //ส่ง LINE แจ้งลูกค้าว่ามีใบสัญญาให้เซ็น 
    await notifyContractSent(contract.contract_id);
    return NextResponse.json({ contract_id: contract.contract_id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
