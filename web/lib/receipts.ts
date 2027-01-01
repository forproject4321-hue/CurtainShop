// ตัวช่วยตอนออกใบเสร็จไม่สำเร็จ แล้วแอดมินกดใหม่ (ใช้ใน app/api/admin/receipts/route.ts)
import "server-only";
import { FA_DOC_TYPE } from "./documents";
import { flowAccount, type DocType } from "./flowaccount";

// บล็อก 1: FA ตอบว่าไม่รับ → เก็บรหัสไว้บอกแอดมิน
//   ต่างจาก error ทั่วไป (เน็ตหลุด / ขอ token ไม่ได้) ซึ่งกดใหม่แล้วอาจหาย
export class FaRejected extends Error {}

// รู้สาเหตุแน่ชัด → ข้อความใน error คือสิ่งที่ร้านเห็นได้เลย
export class ShopMessage extends Error {}

// { status: 400, data: { status: false, code: 70002 } } → throw FaRejected("70002") · สำเร็จ → ไม่ทำอะไร
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function checkFa(res: { status: number; data: any }) {
  if (res.status === 200 && res.data?.status) return;
  console.error("FlowAccount ไม่รับ:", JSON.stringify(res)); // เหตุผลเต็มๆ ดูใน terminal
  throw new FaRejected(String(res.data?.code || res.status));
}

// ข้อความที่แอดมินเห็น บอกว่าต้องทำอะไรต่อ
//   sourceName = ใบต้นทางที่ให้ไปตรวจใน FA เช่น "ใบแจ้งหนี้ BL001" (ใบใหม่สร้างต่อจากใบนี้)
export function faErrorText(error: unknown, documentName: string, sourceName: string) {
  if (error instanceof ShopMessage) return error.message;
  if (error instanceof FaRejected) {
    return `ออก${documentName}ไม่ได้ กรุณาเปิด FlowAccount ตรวจว่า${sourceName} ถูกยกเลิกหรือแก้ไขอยู่ไหม แล้วกดอีกครั้ง (รหัส ${error.message})`;
  }
  return `ติดต่อ FlowAccount ไม่ได้ ยังไม่ได้ออก${documentName} กรุณากดอีกครั้งภายหลัง`;
}

// บล็อก 2: บัญชีธนาคารที่ตั้งไว้ ยังมีอยู่ใน FA ไหม (ร้านอาจลบ / เปลี่ยนบัญชี)
//   เลขผิด FA จะสร้างใบเสร็จค้างไว้โดยไม่รับเงิน จึงต้องเช็กก่อนออกเอกสาร
export async function bankAccountExists(bankAccountId: number): Promise<boolean> {
  const res = await flowAccount("GET", "/bank-accounts");
  checkFa(res);
  // คำตอบเป็นรายการบัญชี เช่น [{ bankAccountId: "12345", bankName: "KasikornBank" }]
  const accounts: { bankAccountId: string }[] = res.data.data.list ?? res.data.data;
  return accounts.some((account) => Number(account.bankAccountId) === bankAccountId);
}

// บล็อก 3: ดูเอกสาร 1 ใบใน FA
const RECEIPT_TYPE = 9; // เลขประเภทเอกสารใบเสร็จของ FA
const VOID_STATUS = 7;  // เลขสถานะ "ยกเลิก" ของ FA
// สถานะที่ FA ล็อกไว้เพราะเคยออกใบต่อไปแล้ว: ใบแจ้งหนี้ / ใบกำกับภาษี
const LOCKED_STATUS = ["approvedAndProcessed", "invoiceReceived"];

async function getDocument(docType: DocType, recordId: number) {
  const res = await flowAccount("GET", `/${docType}/${recordId}`);
  checkFa(res);
  return res.data.data.list[0];
}

// ใบนี้ถูกลบใน FA แล้วไหม
export async function isDeleted(docType: DocType, recordId: number): Promise<boolean> {
  const document = await getDocument(docType, recordId);
  return Boolean(document.isDelete);
}

// บล็อก 4: หาใบที่สร้างต่อจากใบต้นทางไปแล้ว จะได้ไม่ออกซ้ำ
//   เจอ → คืนใบนั้น ไม่เจอ → ปลดล็อกใบต้นทางให้ออกใบใหม่ได้ แล้วคืน null
async function findNextDocument(source: { docType: DocType; recordId: number; name: string }, next: { docType: DocType; typeNumber: number }) {
  const document = await getDocument(source.docType, source.recordId);
  const title = `${source.name} ${document.documentSerial}`; // เช่น "ใบแจ้งหนี้ BL001"

  // ใบต้นทางหาย / ถูกยกเลิก → หยุด ให้ร้านตัดสินใจเอง (อาจตั้งใจหรือกดผิด)
  if (document.isDelete) {
    throw new ShopMessage(`${title} ถูกลบใน FlowAccount แล้ว ระบบออกเอกสารต่อไม่ได้`);
  }
  if (Number(document.status) === VOID_STATUS) {
    throw new ShopMessage(`${title} ถูกยกเลิกอยู่ ถ้ายกเลิกผิด ให้เปลี่ยนสถานะเป็น "รอดำเนินการ" ใน FlowAccount แล้วกดอีกครั้ง`);
  }

  for (const child of document.referencedToMe ?? []) {
    if (Number(child.documentType) !== next.typeNumber) continue;
    const found = await getDocument(next.docType, Number(child.documentId));
    if (!found.isDelete && Number(found.status) !== VOID_STATUS) return found; // ลบ / ยกเลิกไปแล้ว = ไม่นับ
  }

  // ล็อกอยู่ทั้งที่ไม่มีใบต่อแล้ว (มีคนลบใน FA) → ปลดล็อก ไม่งั้นออกใบใหม่ไม่ได้ (รหัส 70002)
  if (LOCKED_STATUS.includes(document.statusString)) {
    checkFa(await flowAccount("POST", `/${source.docType}/${source.recordId}/status/awaiting`));
  }
  return null;
}

// บล็อก 5: ใบกำกับภาษีที่ออกจากใบแจ้งหนี้นี้ไปแล้ว (เช่น เน็ตหลุดก่อนเราบันทึก) · ไม่มี = null
export async function findTaxInvoice(invoiceRecordId: number) {
  return await findNextDocument(
    { docType: "billing-notes", recordId: invoiceRecordId, name: "ใบแจ้งหนี้" },
    { docType: "tax-invoices", typeNumber: FA_DOC_TYPE.taxInvoice },
  );
}

// บล็อก 6: ใบเสร็จที่ค้างใน FA (รอบก่อน FA สร้างใบแล้ว แต่รับเงินไม่ผ่าน) → รับเงินต่อให้จบ · ไม่มี = null
//   payment = ข้อมูลการรับเงิน เช่น { paymentStructureType, paymentMethod, paymentDate, collected, ... }
export async function findStuckReceipt(taxRecordId: number, payment: object) {
  const receipt = await findNextDocument(
    { docType: "tax-invoices", recordId: taxRecordId, name: "ใบกำกับภาษี" },
    { docType: "receipts", typeNumber: RECEIPT_TYPE },
  );
  if (receipt === null) return null;

  // ยังไม่ได้รับเงิน → รับเงินที่ใบเดิม ไม่สร้างใบใหม่
  if (Number(receipt.payments?.collected ?? 0) === 0) {
    checkFa(await flowAccount("POST", `/receipts/${receipt.recordId}/payment`, payment));
  }
  return receipt;
}
