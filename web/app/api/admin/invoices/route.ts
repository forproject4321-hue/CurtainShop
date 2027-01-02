// POST /api/admin/invoices   ออกใบแจ้งหนี้ใน FlowAccount + บันทึก DB + แจ้ง LINE
//   body: { quotation_id: 30, type: "deposit" } = มัดจำ   หน้าที่เรียก: app/admin/contracts/[id]/IssueDepositInvoiceButton.tsx
//   body: { quotation_id: 30, type: "balance" } = คงเหลือ  หน้าที่เรียก: app/admin/jobs/IssueBalanceInvoiceButton.tsx
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { meetsRequirements, requires } from "@/lib/status-rules";
import { flowAccount } from "@/lib/flowaccount";
import { amountFields, contactFields, FA_DOC_TYPE, faDoc, itemListText, r2, today } from "@/lib/documents";
import { notifyInvoiceIssued } from "@/lib/line";
import { installmentRemarks } from "@/lib/quotation";

export async function POST(req: Request) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id,type  → 400  
  const body = await req.json().catch(() => null);
  if (!/^\d+$/.test(body?.quotation_id )) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 400 });
  const type = body.type;
  if (type !== "deposit" && type !== "balance") {
    return NextResponse.json({ error: "ชนิดใบแจ้งหนี้ไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    // บล็อก 3: หาใบเสนอราคา + เช็กใบสัญญา (มัดจำ) / เช็กงานเสร็จ (คงเหลือ) → 404 / 409
    const quotation = await prisma.quotation.findUnique(
    { where: { quotation_id: Number(body.quotation_id) },
     include:{
        contract: true,
        job: true,
        invoice: {select: {type: true}} ,//ถ้าตรวจแล้วเจอ = แสดงว่าเคยออกแล้วใช้กับบล็อค 4
       quotation_item: {include: {product: true}},
    }
   }
    );
    
    if (!quotation) return NextResponse.json({ error: "ไม่พบใบเสนอราคา" }, { status: 404 });
    // มัดจำ: ใบสัญญาต้องตรวจผ่านแล้ว
    if (type === "deposit" && !meetsRequirements(requires.invoice,{ contract :quotation.contract?.status ?? "" })) {
      return NextResponse.json({ error: "ใบสัญญายังไม่ผ่านการตรวจสอบ ออกใบแจ้งหนี้ไม่ได้" }, { status: 409 });
    }
    // คงเหลือ: งานต้องเสร็จแล้ว
    if (type === "balance" && quotation.job?.status !== "completed") {
      return NextResponse.json({ error: "งานยังไม่เสร็จ ออกใบแจ้งหนี้คงเหลือไม่ได้" }, { status: 409 });
    }
    //บล็อก 4: 
    // หาใบเสนอราคาใน FA เพื่อ upgrade invoice 
    if(!quotation.flowaccount_record_id){
        return NextResponse.json({ error:"ใบเสนอราคานี้ยังไม่มีใน FlowAccount"},{status:409});
    }
    //หาว่าใบเสนอราคานี้เคยออกงวดนี้ไปหรือยัง 
    if (quotation.invoice.some((invoice) => invoice.type === type)) {
        const typeText = type === "deposit" ? "มัดจำ" : "คงเหลือ";
        return NextResponse.json({ error:`ใบเสนอราคานี้ออกใบแจ้งหนี้${typeText}แล้ว`},{status:409});
    }
    //บล็อค 5: เตรียม payload ที่จะใส่ใบแจ้งหนี้
    const total = Number(quotation.total_amount);      // Decimal → Number
    const deposit = Number(quotation.deposit_amount);
    // ยอด + ชื่อรายการ + ชื่องวด แยกตามชนิด (คำเดียวกับใบเสร็จใน api/admin/receipts)
    let amount = deposit;
    let itemName = `ค่ามัดจำ ใบเสนอราคา ${quotation.flowaccount_serial}`;
    let installment = "งวดที่ 1 (มัดจำ)";
    if (type === "balance") {
      amount = r2(total - deposit); // 10,700 - 5,350 = 5,350
      itemName = `ค่างวดคงเหลือ ใบเสนอราคา ${quotation.flowaccount_serial}`;
      installment = "งวดที่ 2 (คงเหลือ)";
    }
    const dueDate = today(7);                          // ครบกำหนด (ยังไม่สเถียร)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const customer = (quotation.details as any).customer;

    //ตัว description list item ในใบเอกสาร 
    const sets = Number(quotation.set_count) || 1;
    const description = itemListText(quotation.quotation_item, sets);
    //ตัว หมายเหตุเอกสารอ้างอิงใบเสนอราคา 
    const remarks = installmentRemarks(installment, total, quotation.flowaccount_serial)
    
    // บล็อก 6: ออกใบแจ้งหนี้ใน FA → 502
    //   ช่องที่ทั้ง 2 งวดใช้เหมือนกัน
    const payload = {
        creditType: 1,
        dueDate: dueDate,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        projectName: (quotation.details as any).project_name ?? "",
        reference: quotation.flowaccount_serial,
         ...contactFields(customer),
         ...amountFields(amount, itemName, description),
         remarks: remarks,
    };

    let doc = null;
    try {
      let res = null;
      if (type === "deposit") {
        // มัดจำ: แปลง (upgrade) จากใบเสนอราคา
        res = await flowAccount("POST", "/upgrade/billing-notes", {
          ...payload,
          documentReference: [
            {
              recordId: Number(quotation.flowaccount_record_id),
              referenceDocumentSerial: quotation.flowaccount_serial,
              referenceDocumentType: FA_DOC_TYPE.quotation,
            },
          ],
          documentStructureType: "UpgradeSimpleDocument",
        });
      } else {
        // คงเหลือ: FA ไม่ให้ upgrade ใบเสนอราคาใบเดิมซ้ำ (code 70002)
        //   จึงสร้างใบใหม่ แล้วอ้างเลขใบเสนอราคาในช่อง reference กับหมายเหตุแทน
        res = await flowAccount("POST", "/billing-notes", {
          ...payload,
          publishedOn: today(),
          documentStructureType: "SimpleDocument",
        });
      }
      doc = faDoc(res);
    } catch {
    doc = null;
    }
    if (doc === null) {
    // ดักส่งไม่ไปตามเงื่อนไข faDoc
    return NextResponse.json({ error:"ส่งใบแจ้งหนี้ไป FlowAccount ไม่สำเร็จ กรุณาลองใหม่"},{status:502});
    }
    // บล็อก 7: FA ผ่านแล้ว → บันทึกใบแจ้งหนี้ (ทำหลัง FA เพื่อไม่ให้มีแถวค้างใน DB ถ้า FA ไม่ผ่าน)
    const invoice = await prisma.invoice.create({
    data: {
        quotation_id: quotation.quotation_id,          
        type: type,
        amount: amount,                 
        due_date: new Date(dueDate),               
        flowaccount_record_id: BigInt(doc.recordId),  
        flowaccount_serial: doc.documentSerial,     
    },
    });
    // บล็อค 8: ส่ง LINE แจ้งลูกค้าสร้างใบแจ้งหนี้แล้ว
    await notifyInvoiceIssued(invoice.invoice_id);
    return NextResponse.json({ invoice_id: invoice.invoice_id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}