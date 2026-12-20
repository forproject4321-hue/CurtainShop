// เรียก FlowAccount Open API 
//คู่มือ: https://developers.flowaccount.com/tutorial/connect/client-credentials-flow
import "server-only";
import { prisma } from "./prisma";
import { contactFields } from "./documents";
import { branchCode, HEAD_OFFICE } from "./buyer-rules";

// บล็อก 1: ค่าตั้งต้น + ชนิดเอกสาร
const BASE_URL = process.env.FLOWACCOUNT_BASE_URL; 
export const DOC_TYPES = ["quotations", "billing-notes", "tax-invoices", "receipts"] as const;

export type DocType = (typeof DOC_TYPES)[number];
// ชื่อเอกสารจาก URL ใช้ได้ไหม เช่น "quotations" → true / "abc" → false
export function isDocType(value: string): value is DocType {
  const allowed: readonly string[] = DOC_TYPES;
  return allowed.includes(value);
}


// บล็อก 2: ขอ token (Client Credentials)
// token ใช้ได้ 1 วัน (expires_in = 86400 วิ) → เก็บไว้ใช้ซ้ำ ไม่ต้องขอใหม่ทุก request (คู่มือแนะนำ)
let cachedToken: { value: string; expiresAt: number } | null = null;

// เผื่อเวลาก่อนหมดอายุจริง กัน token หมดกลางทางระหว่างส่งเอกสาร
const TOKEN_SAFETY_SECONDS = 60;

// คืน access_token ที่ยังใช้ได้ เช่น → "eyJhbGciOi..." / ขอไม่สำเร็จ = throw
async function getToken(): Promise<string> {
  // มี token ที่ยังไม่หมดอายุ → ใช้ตัวเดิม
  if (cachedToken !== null && Date.now() < cachedToken.expiresAt) {
    return cachedToken.value;
  }

  const res = await fetch(`${BASE_URL}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: process.env.FLOWACCOUNT_SCOPE ?? "flowaccount-api",
      client_id: process.env.FLOWACCOUNT_CLIENT_ID ?? "",
      client_secret: process.env.FLOWACCOUNT_CLIENT_SECRET ?? "",
    }),
  });

  // FA มักตอบ 200 แม้ผิด แต่ใน body มี { error: "invalid_client" } → ต้องเช็กว่ามี access_token จริง
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw new Error(`ขอ token FlowAccount ไม่สำเร็จ (${res.status}): ${data?.error ?? "อ่านคำตอบไม่ได้"}`);
  }

  // expires_in เป็นวินาที → แปลงเป็นเวลา (มิลลิวินาที) ที่ต้องขอใหม่
  const lifeSeconds = Number(data.expires_in) - TOKEN_SAFETY_SECONDS;
  cachedToken = { value: data.access_token, expiresAt: Date.now() + lifeSeconds * 1000 };
  return cachedToken.value;
}


// บล็อก 3: ยิง API
//   ("POST", "/quotations", {...}) → { status: 200, data: { status: true, data: { recordId: 123, documentSerial: "QT..." } } }
export async function flowAccount(method: string, path: string, body?: unknown) {
  const token = await getToken();

  let json: string | undefined = undefined; // GET ไม่มี body
  if (body !== undefined) {
    json = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: json,
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// บล็อก 4: ลิงก์แชร์เอกสาร
export async function shareLink(docType: DocType, recordId: number): Promise<string | null> {
  const { status, data } = await flowAccount("POST", `/${docType}/sharedocument`, { documentId: recordId, culture: "th" });
  if (status !== 200 || !data?.status) {
    return null;
  }
  return data.data?.link ?? null;
}

// ลิงก์เอกสารใช้ได้ไหม (ลิงก์เสีย = ลูกค้าห้ามยืนยัน)
//   ใบโดนลบใน FA → ขอลิงก์ไม่ได้ → false · ได้ลิงก์แต่เปิดแล้วไม่ใช่ 200 → false
export async function linkWorks(docType: DocType, recordId: number): Promise<boolean> {
  const link = await shareLink(docType, recordId);
  if (!link) return false;
  const page = await fetch(link).catch(() => null); // เน็ตหลุด = null
  return page !== null && page.status === 200;
}

// บล็อก 5: รายชื่อลูกค้าใน FlowAccount
//   ไม่บอก id = FA อาจสร้างรายชื่อซ้ำทุกใบ → สร้างครั้งเดียว แล้วเก็บ id ไว้ใน customer.details.fa_contacts
//   ลูกค้า 1 คนมีได้หลายรายชื่อ (ตัวเอง / บริษัท / สาขา) → คีย์ = ประเภท|เลขภาษี|ชื่อ|รหัสสาขา
//   เช่น { "1||สมชาย ใจดี": 123, "3|0105555555555|บริษัท เอ จำกัด|00001": 456 }
// คืน id · สร้างไม่สำเร็จ = null (ใบเสนอราคายังส่งได้ แค่ไม่ผูกรายชื่อ)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function faContactId(customerId: number, buyer: any): Promise<number | null> {
  const fields = contactFields(buyer);
  const code = branchCode(buyer); // สำนักงานใหญ่ / บุคคลธรรมดา = ""
  const parts = [fields.contactGroup, fields.contactTaxId, String(fields.contactName).trim()];
  if (code !== "") parts.push(code);
  const key = parts.join("|"); // เช่น "1||สมชาย ใจดี"

  // เคยเก็บ id ไว้แล้ว → ใช้เลย
  const customer = await prisma.customer.findUnique({ where: { customer_id: customerId } });
  const details = (customer?.details ?? {}) as { fa_contacts?: Record<string, number> };
  const saved = details.fa_contacts ?? {};
  if (saved[key]) return saved[key];

  // ยังไม่มี → สร้างใน FA (ตอบกลับ id อยู่ที่ data.list[0].id)
  let id: number | null = null;
  try {
    const { data } = await flowAccount("POST", "/contacts", {
      ...fields,
      contactType: 3, // 3 = ลูกค้า
      contactBranchCode: code,
      contactBranch: buyer.branch_name || HEAD_OFFICE,
    });
    id = Number(data?.data?.list?.[0]?.id) || null;
  } catch {
    id = null; // ขอ token ไม่ได้ / เน็ตหลุด
  }
  if (id === null) return null;

  // เก็บไว้ ใบต่อไปไม่ต้องสร้างซ้ำ (ข้อมูลอื่นใน details คงเดิม)
  await prisma.customer.update({
    where: { customer_id: customerId },
    data: { details: { ...details, fa_contacts: { ...saved, [key]: id } } },
  });
  return id;
}
