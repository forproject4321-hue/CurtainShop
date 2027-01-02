// POST /api/admin/receipts   ออกใบกำกับภาษีและใบเสร็จ
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { installmentRemarks } from "@/lib/quotation";
import { amountFields, contactFields, FA_DOC_TYPE, faDoc, itemListText } from "@/lib/documents";
import { flowAccount } from "@/lib/flowaccount";
import { notifyReceiptIssued } from "@/lib/line";
import { bankAccountExists, checkFa, faErrorText, findStuckReceipt, findTaxInvoice, isDeleted } from "@/lib/receipts";

export async function POST(req: Request) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
 // บล็อก 2: อ่าน payment_id แล้วหารายการชำระ → 404
  const body = await req.json().catch(() => null); // ส่งมาไม่ใช่ JSON = null
  const paymentId = Number(body?.payment_id);
  if (!Number.isInteger(paymentId)) {
    return NextResponse.json({ error: "ไม่พบรายการชำระ" }, { status: 404 });
  }

  const payment = await prisma.payment.findUnique({
    where: { payment_id: paymentId },
    include: {
            invoice: { include: { quotation: { include: { quotation_item: { include: { product: true } } } } } },
      tax_invoice: true,
      receipt: true,
    },
  });
  if (!payment) return NextResponse.json({ error: "ไม่พบรายการชำระ" }, { status: 404 });
    // บล็อก 3: เช็กว่าออกใบเสร็จได้ไหม → 409
  if (payment.status !== "paid") {
    return NextResponse.json({ error: "รายการนี้ยังไม่ได้ชำระเงิน" }, { status: 409 });
  }
  if (payment.receipt !== null) { //เชคแค่ใบเสร็จก็พอ เพราะใบเสร็จออกหลังใบกำกับภาษี เปนกระบวนการท้ายสุดยังไงต้องมีใบกำกับภาษีแน่ๆ
    return NextResponse.json({ error: "ออกใบเสร็จแล้ว" }, { status: 409 });
  }
  if (payment.invoice.flowaccount_record_id === null) {
    return NextResponse.json({ error: "ใบแจ้งหนี้นี้ยังไม่มีใน FlowAccount" }, { status: 409 });
  }
  // บล็อก 4: เตรียมข้อมูลที่ใช้ทั้ง 2 ใบ
  const invoice = payment.invoice;
  const quotation = invoice.quotation;
  const amount = Number(payment.amount); // ยอดที่ลูกค้าจ่ายจริง

  // ชื่อรายการ + ชื่องวด แยกตามชนิดใบแจ้งหนี้
  let itemName = `ค่างวดคงเหลือ ใบเสนอราคา ${quotation.flowaccount_serial}`;
  let installment = "งวดที่ 2 (คงเหลือ)";
  if (invoice.type === "deposit") {
    itemName = `ค่ามัดจำ ใบเสนอราคา ${quotation.flowaccount_serial}`;
    installment = "งวดที่ 1 (มัดจำ)";
  }

    // ข้อความในเอกสาร: รายการสินค้า + หมายเหตุ
  const sets = Number(quotation.set_count) || 1;
  const description = itemListText(quotation.quotation_item, sets);
  const remarks = installmentRemarks(installment, Number(quotation.total_amount), quotation.flowaccount_serial);

  // ชื่อ ที่อยู่ เลขภาษีของลูกค้า ที่คัดลอกไว้ในใบเสนอราคา
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const customer = (quotation.details as any).customer;

  // วันที่บนเอกสาร = วันที่รับเงิน ตามเวลาไทย เช่น "2027-01-02"
  const paidAt = payment.paid_at ?? new Date();
  const paidDate = paidAt.toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
    
  // จ่ายด้วย QR ต้องมีบัญชีธนาคารใน FA · เช็กก่อนออกเอกสาร จะได้ไม่มีใบค้าง
  const bankAccountId = Number(process.env.FLOWACCOUNT_BANK_ACCOUNT_ID);
  if (payment.pay_method !== "cash") {
    try {
      if (!(await bankAccountExists(bankAccountId))) {
        return NextResponse.json({ error: "ไม่พบบัญชีธนาคารของร้านใน FlowAccount (อาจถูกลบหรือเปลี่ยน) กรุณาแก้เลขบัญชีในการตั้งค่าระบบ" }, { status: 409 });
      }
    } catch {
      return NextResponse.json({ error: "ติดต่อ FlowAccount ไม่ได้ ยังไม่ได้ออกเอกสาร กรุณากดอีกครั้งภายหลัง" }, { status: 502 });
    }
  }

  // บล็อก 5: ออกใบกำกับภาษี (รอบก่อนออกไปแล้ว = ข้าม · ร้านลบใบเดิมใน FA = ออกใบใหม่) → 502
  let taxInvoice = payment.tax_invoice;
  try {
    if (taxInvoice !== null && (await isDeleted("tax-invoices", Number(taxInvoice.flowaccount_record_id)))) {
      taxInvoice = null;
    }

    if (taxInvoice === null) {
      // FA อาจมีใบนี้แล้วแต่เราไม่ได้บันทึก -> ใช้ใบเดิม ไม่ออกซ้ำ
      let doc = await findTaxInvoice(Number(invoice.flowaccount_record_id));
      if (doc === null) {
        const res = await flowAccount("POST", "/upgrade/tax-invoices", {
          ...contactFields(customer),
          ...amountFields(amount, itemName, description),
          publishedOn: paidDate,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          projectName: (quotation.details as any).project_name ?? "",
          reference: invoice.flowaccount_serial,
          remarks: remarks,
          documentReference: [
            {
              recordId: Number(invoice.flowaccount_record_id),
              referenceDocumentSerial: invoice.flowaccount_serial,
              referenceDocumentType: FA_DOC_TYPE.billingNote, // สร้างต่อจากใบแจ้งหนี้
            },
          ],
          documentStructureType: "UpgradeSimpleDocument",
        });
        checkFa(res); // FA ไม่รับ → ไป catch
        doc = faDoc(res);
      }

      // บันทึกทันที ถ้าใบเสร็จพัง กดใหม่จะได้ไม่ออกใบนี้ซ้ำ
      //   upsert = ยังไม่มีแถว -> สร้าง มีแถวของใบเก่าที่ถูกลบ -> เปลี่ยนเป็นเลขใบใหม่
      const taxData = {
        tax_id: customer.tax_id || null,
        flowaccount_record_id: BigInt(doc.recordId),
        flowaccount_serial: doc.documentSerial,
      };
      taxInvoice = await prisma.tax_invoice.upsert({
        where: { payment_id: payment.payment_id },
        create: { payment_id: payment.payment_id, ...taxData },
        update: taxData,
      });
    }
  } catch (error) {
    return NextResponse.json({ error: faErrorText(error, "ใบกำกับภาษี", `ใบแจ้งหนี้ ${invoice.flowaccount_serial}`) }, { status: 502 });
  }

  // บล็อก 6: ออกใบเสร็จ พร้อมบันทึกรับเงินใน FA → 502
  // วิธีรับเงิน: ตั้งต้นเป็นโอน (QR) ถ้าเป็นเงินสดค่อยเปลี่ยน
  let paymentType = "PaymentReceivingTransfer";
  let paymentInfo: object = {
    paymentMethod: 5, // 5 = โอน
    bankAccountId: bankAccountId, // บัญชีร้านใน FA
    paymentRemarks: "ชำระผ่าน QR PromptPay",
    paymentDate: paidDate,
    collected: amount, // ยอดที่รับมา
  };
  if (payment.pay_method === "cash") {
    paymentType = "PaymentReceivingCash";
    paymentInfo = {
      paymentMethod: 1, // 1 = เงินสด
      paymentRemarks: "รับชำระเงินสด",
      paymentDate: paidDate,
      collected: amount,
    };
  }

  let receiptDoc = null;
  try {
    // กดซ้ำหลังรอบก่อนพัง → หาใบเสร็จที่ค้างใน FA ก่อน จะได้ไม่ออกซ้ำ
    if (payment.tax_invoice !== null) {
      receiptDoc = await findStuckReceipt(Number(taxInvoice.flowaccount_record_id), {
        ...paymentInfo,
        paymentStructureType: paymentType,
      });
    }

    // ไม่มีใบค้าง → ออกใบใหม่
    if (receiptDoc === null) {
      const res = await flowAccount("POST", "/upgrade/receipts/with-payment", {
        ...contactFields(customer),
        ...amountFields(amount, itemName, description),
        ...paymentInfo,
        documentPaymentStructureType: `SimpleDocumentWith${paymentType}`,
        creditType: 3, // 3 = เงินสด ไม่มีเครดิต
        publishedOn: paidDate,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        projectName: (quotation.details as any).project_name ?? "",
        reference: invoice.flowaccount_serial,
        remarks: remarks,
        documentReference: [
          {
            recordId: Number(taxInvoice.flowaccount_record_id),
            referenceDocumentSerial: taxInvoice.flowaccount_serial,
            referenceDocumentType: FA_DOC_TYPE.taxInvoice,
          },
        ],
      });
      checkFa(res);
      receiptDoc = faDoc(res);
    }
  } catch (error) {
    return NextResponse.json({ error: faErrorText(error, "ใบเสร็จ", `ใบกำกับภาษี ${taxInvoice.flowaccount_serial}`) }, { status: 502 });
  }

  const receipt = await prisma.receipt.create({
    data: {
      payment_id: payment.payment_id,
      flowaccount_record_id: BigInt(receiptDoc.recordId),
      flowaccount_serial: receiptDoc.documentSerial,
    },
  });
  // บล็อก 7: ออกใบเสร็จงวดคงเหลือแล้ว = ปิดงาน
    if (invoice.type === "balance") {
      await prisma.job.updateMany({
        where: { quotation_id: quotation.quotation_id, status: "completed" }, // ปิดได้จากขั้นเสร็จสิ้นเท่านั้น
        data: { status: "closed" },
      });
    }
  // บล็อก 8: แจ้งลูกค้าทาง LINE การ์ดเดียวบอกทั้ง 2 ใบ
  await notifyReceiptIssued(receipt.receipt_id);
  return NextResponse.json({ ok: true });
}