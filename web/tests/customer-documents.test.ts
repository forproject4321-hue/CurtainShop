// ทดสอบเอกสารที่ลูกค้าเห็น (lib/customer-data.ts): ใบกำกับภาษี + ใบเสร็จ
//   รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง prisma
import { customerDocuments, customerPaymentHistory, ownsDocument } from "@/lib/customer-data";
import { prisma } from "@/lib/prisma";
import { testCase, testCaseEach } from "./test-case";

jest.mock("@/lib/prisma", () => ({
  prisma: {
    quotation: { findMany: jest.fn() },
    invoice: { findMany: jest.fn() },
    contract: { findMany: jest.fn() },
    payment: { findMany: jest.fn() },
    tax_invoice: { findMany: jest.fn(), findFirst: jest.fn() },
    receipt: { findMany: jest.fn(), findFirst: jest.fn() },
  },
}));

const findTaxInvoice = prisma.tax_invoice.findFirst as jest.Mock;
const findReceipt = prisma.receipt.findFirst as jest.Mock;

// ลูกค้าไม่ได้ติ๊ก "ขอใบกำกับภาษี"
const QUOTATION = { flowaccount_serial: "QT001", details: { want_tax_invoice: false } };
const PAYMENT = { amount: 4700, pay_method: "qr_code", invoice: { type: "deposit", flowaccount_serial: "BL001", quotation: QUOTATION } };
const TAX_INVOICE = { tax_invoice_id: 7, flowaccount_serial: "TAX001", flowaccount_record_id: BigInt(700), created_at: new Date(), payment: PAYMENT };
const RECEIPT = { receipt_id: 8, flowaccount_serial: "RE001", flowaccount_record_id: BigInt(800), created_at: new Date(), payment: PAYMENT };

beforeEach(() => {
  jest.resetAllMocks();
  for (const table of [prisma.quotation, prisma.invoice, prisma.contract]) (table.findMany as jest.Mock).mockResolvedValue([]);
  (prisma.tax_invoice.findMany as jest.Mock).mockResolvedValue([TAX_INVOICE]);
  (prisma.receipt.findMany as jest.Mock).mockResolvedValue([RECEIPT]);
  (prisma.payment.findMany as jest.Mock).mockResolvedValue([{ ...PAYMENT, payment_id: 38, paid_at: new Date(), tax_invoice: TAX_INVOICE, receipt: RECEIPT }]);
});

const DOCUMENTS = { code: "ADD-MYDOC", ref: "-", verified: true };

describe("เอกสารของลูกค้า", () => {
  testCase(DOCUMENTS, {
    no: "01",
    category: "Positive",
    scenario: "ลูกค้าไม่ได้ติ๊กขอใบกำกับภาษี → ยังเห็นทั้งใบกำกับภาษีและใบเสร็จ",
    prerequisites: "ร้านออกเอกสารแล้ว",
    data: "want_tax_invoice = false",
    steps: ["เรียก customerDocuments", "เรียก customerPaymentHistory"],
    expected: "เห็น TAX001 และ RE001 ทั้ง 2 ที่",
  }, async () => {
    const documents = await customerDocuments(1);
    expect(documents.tax_invoices).toMatchObject([{ serial: "TAX001", record_id: "700", amount: 4700 }]);
    expect(documents.receipts).toMatchObject([{ serial: "RE001", record_id: "800", amount: 4700 }]);
    expect(await customerPaymentHistory(1)).toMatchObject([{ tax_serial: "TAX001", receipt_serial: "RE001" }]);
  });

  const OWNER_CASES = [
    { name: "ใบกำกับภาษี", docType: "tax-invoices", find: findTaxInvoice, document: TAX_INVOICE },
    { name: "ใบเสร็จ", docType: "receipts", find: findReceipt, document: RECEIPT },
  ];
  testCaseEach(DOCUMENTS, OWNER_CASES, {
    no: "02",
    category: "Authorization",
    scenario: "เปิดได้เฉพาะเอกสารของตัวเอง",
    prerequisites: "-",
    data: "ใบของตัวเอง · ใบของคนอื่น (ค้นไม่เจอ)",
    steps: ["เรียก ownsDocument"],
    expected: "true / false · ค้นด้วยเลขลูกค้าเสมอ",
  }, async (owner) => {
    owner.find.mockResolvedValue(owner.document);
    expect(await ownsDocument(1, owner.docType, 700)).toBe(true);
    expect(JSON.stringify(owner.find.mock.calls[0][0].where, (key, value) => (typeof value === "bigint" ? String(value) : value))).toContain('"customer_id":1');
    owner.find.mockResolvedValue(null);
    expect(await ownsDocument(1, owner.docType, 700)).toBe(false);
  });
});
