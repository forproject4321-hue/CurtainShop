// เรียก FlowAccount Open API ใช้ฝั่งเซิร์ฟเวอร์เท่านั้น
import "server-only";
import { contactFields } from "./documents";
import { branchCode, HEAD_OFFICE } from "./buyer-rules";

const BASE_URL = process.env.FLOWACCOUNT_BASE_URL!;

// เอกสารที่ใช้ในโปรเจค (ใบแจ้งหนี้ = billing-notes)
export const DOC_TYPES = ["quotations", "billing-notes", "tax-invoices", "receipts"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export function isDocType(value: string): value is DocType {
  return (DOC_TYPES as readonly string[]).includes(value);
}

// เก็บ token ไว้ใช้ซ้ำจนกว่าจะหมดอายุ
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;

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

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`ขอ token ไม่สำเร็จ (${res.status}): ${data.error ?? JSON.stringify(data)}`);
  }

  // ลบ 60 วิ กันหมดอายุระหว่างใช้งาน
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
  return cachedToken.value;
}

// ยิง request ไป FlowAccount แล้วคืน status + body ตามที่ได้มา
export async function flowAccount(method: string, path: string, body?: unknown) {
  const token = await getToken();

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

// ---------- ผู้ติดต่อ (สมุดรายชื่อ) ----------
// ส่งเอกสารโดยไม่มี contactId = FlowAccount สร้างผู้ติดต่อใหม่ทุกใบ (ทดสอบใน sandbox: ส่ง 2 ใบชื่อเดียวกัน ได้ 2 รายชื่อ)
// จึงสร้างผู้ติดต่อครั้งเดียวต่อ "ลูกค้า + ชื่อบนเอกสาร + เลขผู้เสียภาษี + รหัสสาขา" แล้วจำ id ไว้ใน customer.details.fa_contacts
//   ชื่อหรือเลขภาษีต่าง = คนละรายชื่อ (เช่น ออกในนามตัวเอง / ในนามบริษัท) เหมือนหน้าเว็บ FlowAccount
//   สาขาต่าง = คนละรายชื่อ (บริษัทเดียวกัน สาขา 00001 กับ 00002 ต้องออกใบกำกับภาษีคนละสาขา)
//   ที่อยู่ เบอร์ อีเมล ต่างได้ ใช้รายชื่อเดิม ข้อมูลบนเอกสารเป็นสำเนาของใบนั้น (ไม่แก้รายชื่อ)
type Db = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
type ContactFields = Record<string, string | number>;

// คีย์ใน customer.details.fa_contacts เช่น "3|0105555555555|บริษัท เอ จำกัด" · สาขา = ต่อท้าย "|00001"
//   สำนักงานใหญ่ / บุคคลธรรมดา ไม่ต่อท้าย → คีย์เดิมที่บันทึกไว้ก่อนมีรหัสสาขายังใช้ได้
function contactKey(c: ContactFields, code: string) {
  const parts = [c.contactGroup, c.contactTaxId || "", String(c.contactName).trim()];
  if (code) {
    parts.push(code);
  }
  return parts.join("|");
}

// คืน id ผู้ติดต่อใน FlowAccount ของลูกค้าคนนี้ ไม่มีก็สร้างให้ / สร้างไม่สำเร็จ = null (ส่งเอกสารแบบเดิมได้)
//   customer = สำเนาลูกค้า (quotation.details.customer) ต้องใช้ทั้งก้อน เพราะรายชื่อแยกรหัสสาขา / ชื่อสาขาเป็น 2 ช่อง
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function faContactId(db: Db, customerId: number, customer: any): Promise<number | null> {
  const c = contactFields(customer);
  const code = branchCode(customer);
  const key = contactKey(c, code);

  // รายชื่อลูกค้าใน FlowAccount: รหัสสาขา (contactBranchCode) กับ ชื่อสาขา (contactBranch) แยกช่อง
  //   สาขา → { code: "00001", name: "บางนา" } · สำนักงานใหญ่ / บุคคลธรรมดา → { code: "", name: "สำนักงานใหญ่" }
  //   ข้อมูลเก่าที่ไม่มีชื่อสาขา → ใช้รหัสเป็นชื่อไปก่อน
  let branchName = HEAD_OFFICE;
  if (code) {
    branchName = customer.branch_name || code;
  }
  const saved = await db.query(`select details->'fa_contacts'->>$2 as id from customer where customer_id = $1`, [customerId, key]);
  if (saved.rows[0]?.id) return Number(saved.rows[0].id);

  const { status, data } = await flowAccount("POST", "/contacts", {
    contactType: 3, // ลูกค้า
    contactGroup: c.contactGroup, // required
    contactName: c.contactName, // required
    contactAddress: c.contactAddress,
    contactZipCode: c.contactZipCode,
    contactTaxId: c.contactTaxId,
    contactBranchCode: code,
    contactBranch: branchName,
    contactPerson: c.contactPerson,
    contactEmail: c.contactEmail,
  });
  // POST /contacts ตอบเป็นรายการ: id อยู่ที่ data.list[0].id
  const id = status === 200 && data?.status ? Number(data.data?.list?.[0]?.id) || null : null;
  if (!id) return null;

  await db.query(
    `update customer
        set details = jsonb_set(coalesce(details, '{}'::jsonb), '{fa_contacts}',
                                coalesce(details->'fa_contacts', '{}'::jsonb) || jsonb_build_object($2::text, $3::bigint))
      where customer_id = $1`,
    [customerId, key, id],
  );
  return id;
}

// ---------- ส่งเอกสารพร้อมรายชื่อ (กันรายชื่อถูกแก้ในหน้าเว็บ FlowAccount) ----------
// ถ้าแอดมินแก้ / ลบรายชื่อในหน้าเว็บ FlowAccount (เช่น เปลี่ยนเป็นนิติบุคคล) ชื่อบนเอกสารจะไม่ตรงกับรายชื่อของ contactId
// แล้ว FlowAccount ปฏิเสธเอกสาร (ทดสอบใน sandbox: "One or more validation errors occurred.")
//   ส่งไม่ผ่าน + รายชื่อใน FlowAccount ไม่ตรงกับสำเนาแล้วจริง → ลืม id เดิม สร้างรายชื่อใหม่ บันทึกลงใบเสนอราคา ส่งซ้ำ 1 ครั้ง
//   ส่งไม่ผ่านด้วยเหตุอื่น (รายชื่อยังตรง) → คืนผลเดิม ไม่สร้างรายชื่อขยะ
//   ใช้ db ตัวเดียวกับ route (อยู่ใน transaction) ส่งซ้ำแล้วยังไม่ผ่าน route จะ rollback ทุกอย่างกลับ
type FaResult = { status: number; data: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const faOk = (r: FaResult) => r.status === 200 && Boolean(r.data?.status);

// รายชื่อ id นี้ถูกลบ หรือ ประเภท / เลขภาษี / ชื่อ ไม่ตรงกับเอกสารแล้ว (อ่านรายชื่อไม่ได้ = ไม่แน่ใจ ถือว่ายังตรง)
async function contactStale(id: number, c: ContactFields, code: string): Promise<boolean> {
  const { status, data } = await flowAccount("GET", `/contacts/${id}`);
  if (status === 404) return true;
  const fa = data?.data?.list?.[0] ?? data?.data;
  if (status !== 200 || !fa?.contactName) return false;
  const faKey = contactKey({ contactGroup: fa.contactGroup, contactTaxId: fa.contactTaxId ?? "", contactName: fa.contactName }, fa.contactBranchCode ?? "");
  return faKey !== contactKey(c, code);
}

// send = ฟังก์ชันส่งเอกสาร รับสำเนาลูกค้า (quotation.details.customer) ที่จะใช้ประกอบ body
// คืน { res: ผลจาก FlowAccount ครั้งสุดท้าย, customer: สำเนาที่ใช้ (มี fa_contact_id ใหม่ถ้าสร้างรายชื่อใหม่) }
export async function faSendWithContact<C extends { fa_contact_id?: unknown; branch?: string | null; branch_name?: string | null }>(
  db: Db, quotationId: number, customer: C, send: (customer: C) => Promise<FaResult>,
): Promise<{ res: FaResult; customer: C }> {
  const first = await send(customer);
  if (faOk(first) || !customer.fa_contact_id) return { res: first, customer };
  const fields = contactFields(customer);
  const code = branchCode(customer);
  if (!(await contactStale(Number(customer.fa_contact_id), fields, code))) return { res: first, customer };

  const owner = await db.query(
    `select e.customer_id from quotation q join price_estimate e using (estimate_id) where q.quotation_id = $1`, [quotationId]);
  const customerId = Number(owner.rows[0]?.customer_id);
  if (!customerId) return { res: first, customer };

  // ลืม id เดิม แล้วสร้างรายชื่อใหม่จากสำเนาบนเอกสาร
  await db.query(`update customer set details = details #- array['fa_contacts', $2::text] where customer_id = $1`, [customerId, contactKey(fields, code)]);
  const rest = { ...customer };
  delete rest.fa_contact_id;
  const id = await faContactId(db, customerId, rest);
  const fixed = (id ? { ...rest, fa_contact_id: id } : rest) as C;

  // เอกสารที่ออกต่อจากใบเสนอราคานี้ใช้ id ใหม่
  await db.query(`update quotation set details = jsonb_set(details, '{customer}', $2::jsonb) where quotation_id = $1`,
    [quotationId, JSON.stringify(fixed)]);
  return { res: await send(fixed), customer: fixed };
}

// ลิงก์หน้าเอกสารที่ลูกค้าเปิดดู/ดาวน์โหลดได้โดยไม่ต้องล็อกอิน (POST /{docType}/sharedocument)
export async function shareLink(docType: DocType, recordId: number): Promise<string | null> {
  const { status, data } = await flowAccount("POST", `/${docType}/sharedocument`, { documentId: recordId, culture: "th" });
  return status === 200 && data?.status ? data.data?.link ?? null : null;
}

// ไฟล์ PDF ต้นฉบับ (POST /{docType}/{id}/export-pdf/base64) ไม่สำเร็จ = null
export async function exportPdf(docType: DocType, recordId: number): Promise<Buffer | null> {
  const { status, data } = await flowAccount("POST", `/${docType}/${recordId}/export-pdf/base64`, {
    culture: "th",
    document: { original: true, copy: false },
  });
  return status === 200 && data?.status && typeof data.data === "string" ? Buffer.from(data.data, "base64") : null;
}

// เอกสารฉบับทางการพร้อมให้ลูกค้ายืนยันไหม (lib/confirm-rules.ts) = export PDF ได้จริง ไม่นับลิงก์หน้าแชร์
export async function officialPdfAvailable(docType: DocType, recordId: number): Promise<boolean> {
  return (await exportPdf(docType, recordId)) !== null;
}
