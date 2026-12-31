// ทดสอบ API ใบแจ้งหนี้ 1 ใบ (GET /api/liff/invoices/{id})  รันด้วย: npm test
//   ไม่ต่อฐานข้อมูลจริง: จำลอง currentCustomer, customerInvoice
import { GET } from "@/app/api/liff/invoices/[id]/route";
import { currentCustomer } from "@/lib/liff-auth";
import { customerInvoice } from "@/lib/customer-data";
import { testCase } from "./test-case";

jest.mock("@/lib/liff-auth", () => ({
  ...jest.requireActual("@/lib/liff-auth"),
  currentCustomer: jest.fn(),
}));
jest.mock("@/lib/customer-data", () => ({ customerInvoice: jest.fn() }));

const currentCustomerMock = currentCustomer as jest.Mock;
const customerInvoiceMock = customerInvoice as jest.Mock;
const INVOICE = { invoice_id: 5, status: "issued", amount: 1825, is_paid: false, pending_payment_id: null };

async function getInvoice(id: string) {
  const response = await GET(new Request(`http://localhost/api/liff/invoices/${id}`), { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  jest.resetAllMocks();
  currentCustomerMock.mockResolvedValue({ customer_id: 1 });
  customerInvoiceMock.mockResolvedValue(INVOICE);
});

// ยังไม่ได้เทียบเลข UC กับเล่ม → Additional Test
const INV = { code: "ADD-LINV", ref: "-", verified: true };

describe("GET /api/liff/invoices/{id}", () => {
  testCase(INV, {
    no: "01",
    category: "Business Logic",
    scenario: "เปิดใบแจ้งหนี้ของตัวเอง",
    prerequisites: "login LINE เป็นลูกค้า 1",
    data: "id 5",
    steps: ["GET ใบแจ้งหนี้"],
    expected: "200 ได้ใบแจ้งหนี้ หาเฉพาะของลูกค้า 1",
  }, async () => {
    expect(await getInvoice("5")).toEqual({ status: 200, data: { invoice: INVOICE } });
    expect(customerInvoiceMock).toHaveBeenCalledWith(1, 5);
  });

  testCase(INV, {
    no: "02",
    category: "Security",
    scenario: "ไม่ login → 401 · ของคนอื่น / id ผิด → 404",
    prerequisites: "-",
    data: "ไม่มี token, customerInvoice = null, id abc",
    steps: ["GET ทั้ง 3 กรณี"],
    expected: "401, 404, 404",
  }, async () => {
    currentCustomerMock.mockResolvedValueOnce(null);
    expect((await getInvoice("5")).status).toBe(401);
    customerInvoiceMock.mockResolvedValueOnce(null);
    expect((await getInvoice("5")).status).toBe(404);
    expect((await getInvoice("abc")).status).toBe(404);
  });
});
