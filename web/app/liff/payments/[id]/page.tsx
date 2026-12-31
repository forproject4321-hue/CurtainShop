"use client";
// ชำระเงินใบแจ้งหนี้ 1 ใบ (id = invoice_id)
//   ขอ QR → แสดง QR → ถามสถานะทุก 3 วินาที → ชำระแล้ว / หมดอายุ
//   หน้าตาแต่ละช่วงอยู่ใน components/liff/PayPanels.tsx
import { use, useCallback, useEffect, useState } from "react";
import { baht, thDate } from "@/components/admin/ui";
import { useApi, useLiffData } from "@/components/liff/LiffProvider";
import { CheckingPanel, ExpiredPanel, NeedEmailPanel, PaidPanel, QrPanel, RequestQrPanel } from "@/components/liff/PayPanels";
import { invoiceLabel, PageTitle, Panel } from "@/components/liff/ui";

type Invoice = {
  invoice_id: number;
  type: string;                      // deposit / balance
  status: string;                    // issued = จ่ายได้
  amount: number;
  due_date: string;
  flowaccount_serial: string | null;
  is_paid: boolean;
  pending_payment_id: number | null; // QR ที่ขอค้างไว้ · ไม่มี = null
};
type Payment = {
  payment_id: number;
  status: string;                    // pending / paid / expired
  amount: number;
  qr_image?: string | null;          // มีเฉพาะตอน pending · null = Stripe ไม่ให้สแกนแล้ว
  expires_at?: string;
};
type Me = { customer: { email: string } };

const POLL_MS = 3000; // ถามสถานะทุก 3 วินาที

export default function PayInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const api = useApi();
  const { data, error } = useLiffData<{ invoice: Invoice }>(`/api/liff/invoices/${id}`);
  const me = useLiffData<Me>("/api/liff/me");
  const [payment, setPayment] = useState<Payment | null>(null); // null = ยังไม่มี QR
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // กดปุ่ม "ชำระด้วย QR" / "ขอ QR ใหม่"
  async function requestQr() {
    setBusy(true); setMsg(null); // ปิดปุ่มระหว่างรอ กันกดเบิ้ล
    try {
      // ส่งแค่เลขใบ ยอดเงินหลังบ้านดึงจาก DB เอง
      const result = await api<Payment>("/api/liff/payments", {
        method: "POST",
        body: JSON.stringify({ invoice_id: Number(id) }),
      });
      setPayment({ ...result, status: "pending" }); // มีค่าแล้ว หน้าจอเปลี่ยนเป็นรูป QR เอง
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  // ถามสถานะ payment 1 แถว
  const checkStatus = useCallback((paymentId: number) => {
    api<Payment>(`/api/liff/payments/${paymentId}`)
      .then((result) => setPayment(result)) // หน้าจอเปลี่ยนตามสถานะเอง
      .catch(() => {}); // ถามไม่สำเร็จ เช่น เน็ตหลุด → ไม่ต้องทำอะไร ตัวจับเวลาข้างล่างถามใหม่เอง
  }, [api]);

  // เปิดหน้ามาแล้วมี QR ค้างอยู่ → แสดง QR เดิมต่อ
  const pendingPaymentId = data?.invoice.pending_payment_id ?? null;
  useEffect(() => {
    if (pendingPaymentId !== null) checkStatus(pendingPaymentId);
  }, [pendingPaymentId, checkStatus]);

  // ระหว่างรอจ่าย → ถามทุก 3 วินาที · จ่ายแล้ว / หมดอายุ / ออกจากหน้า = หยุดถาม
  let waitingId: number | null = null;
  if (payment?.status === "pending") waitingId = payment.payment_id;
  useEffect(() => {
    if (waitingId === null) return;
    const timer = setInterval(() => checkStatus(waitingId), POLL_MS);
    return () => clearInterval(timer);
  }, [waitingId, checkStatus]);

  if (error) return <><PageTitle title="ชำระเงิน" back="/liff/documents?type=invoices" /><Panel className="text-red-700 text-base">{error}</Panel></>;
  if (!data) return <Panel className="text-center text-muted-foreground">กำลังโหลด...</Panel>;

  const invoice = data.invoice;

  // เลือกช่วงที่จะแสดง (เช็กจ่ายแล้วก่อนเสมอ)
  function currentPanel() {
    if (invoice.is_paid || payment?.status === "paid") return <PaidPanel type={invoice.type} />;
    if (invoice.status !== "issued") {
      return <Panel className="text-center text-base">ใบแจ้งหนี้นี้ยังชำระไม่ได้ กรุณาติดต่อร้าน</Panel>;
    }
    if (payment?.status === "pending" && payment.qr_image && payment.expires_at) {
      return <QrPanel qrImage={payment.qr_image} amount={payment.amount} expiresAt={payment.expires_at} />;
    }
    // รอผลอยู่แต่ไม่มีรูป QR = Stripe รับเงินแล้ว แต่ยังแจ้งมาไม่ถึง
    if (payment?.status === "pending") return <CheckingPanel />;
    if (payment?.status === "expired") return <ExpiredPanel busy={busy} onRequest={requestQr} />;
    if (me.data?.customer.email === "") return <NeedEmailPanel />;
    return <RequestQrPanel busy={busy} onRequest={requestQr} />;
  }

  return (
    <>
      <PageTitle title={`ชำระ${invoiceLabel(invoice.type)}`} back="/liff/documents?type=invoices" />
      <Panel className="text-center space-y-1">
        <p className="text-base text-muted-foreground">ยอดชำระ</p>
        <p className="text-4xl font-bold font-mono text-primary">{baht(invoice.amount)}</p>
        <p className="text-base text-muted-foreground">
          ใบแจ้งหนี้ {invoice.flowaccount_serial ?? `#${invoice.invoice_id}`}
          {!invoice.is_paid && <><br />ครบกำหนด {thDate(invoice.due_date)}</>}
        </p>
      </Panel>
      {msg && <Panel className="text-red-700 text-base">{msg}</Panel>}
      {currentPanel()}
    </>
  );
}
