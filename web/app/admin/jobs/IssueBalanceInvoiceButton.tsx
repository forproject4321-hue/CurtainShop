"use client";
// ปุ่ม "ออกใบคงเหลือ" ท้ายแถว + หน้าต่างถามยืนยัน (หน้ารายการงาน เฉพาะงานที่เสร็จแล้วและยังไม่ออกใบ)
//   ต้องถามก่อน เพราะออกแล้วยกเลิกในระบบไม่ได้ และลูกค้าได้ LINE ทันที
//   กดยืนยัน → POST /api/admin/invoices → รีเฟรชหน้า ปุ่มเปลี่ยนเป็น "รอจ่ายคงเหลือ"
//   หน้าตาเดียวกับ app/admin/contracts/[id]/IssueDepositInvoiceButton.tsx
import { useState } from "react";
import { ReceiptText } from "lucide-react";
import { useRouter } from "next/navigation";

type Props = {
  quotationId: number; // ใช้ยิง API (route รับ quotation_id ไม่ใช่ job_id)
  serial: string;      // เลขที่ใบเสนอราคา
  customer: string;
  totalText: string;   // รวมทั้งสิ้น เช่น "฿21,507.00"
  depositText: string; // มัดจำที่จ่ายแล้ว เช่น "฿10,753.50"
  balanceText: string; // ยอดคงเหลือที่จะออกใบ เช่น "฿10,753.50"
};

export function IssueBalanceInvoiceButton({ quotationId, serial, customer, totalText, depositText, balanceText }: Props) {
  const [open, setOpen] = useState(false); // เปิดหน้าต่างอยู่ไหม
  const [sending, setSending] = useState(false); // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");        // ข้อความผิดพลาดจาก server
  const router = useRouter();
  const titleId = `balance-${quotationId}-title`;

  // ปิดหน้าต่าง (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    setError("");
  }

  async function send() {
    setSending(true);
    setError("");
    const response = await fetch("/api/admin/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quotation_id: quotationId, type: "balance" }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setSending(false);
    if (!response?.ok) {
      setError(data?.error ?? "ออกใบแจ้งหนี้ไม่สำเร็จ กรุณาลองใหม่");
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    // หยุดคลิกไม่ให้ไหลขึ้นไปที่แถว (แถวกดแล้วเปิดใบเสนอราคา)
    <div onClick={(event) => event.stopPropagation()}>
      {/* ขนาดเท่าปุ่มท้ายแถวหน้าใบแจ้งหนี้ · มือถือ + iPad แนวตั้ง = เต็มความกว้างการ์ด */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-3 text-sm font-semibold whitespace-nowrap text-primary-foreground cursor-pointer transition hover:opacity-90 lg:w-32">
        ออกใบคงเหลือ
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด
        <div className="fixed inset-0 z-50 flex cursor-default items-center justify-center bg-black/40 p-4 text-left whitespace-normal backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby={titleId}
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ReceiptText size={22} />
            </div>
            <h2 id={titleId} className="text-center font-serif text-lg font-bold">ออกใบแจ้งหนี้คงเหลือ?</h2>

            {/* ที่มาของยอด ให้ตรวจก่อนออกใบ: รวมทั้งสิ้น - มัดจำ = คงเหลือ */}
            <div className="mt-4 space-y-1 rounded-xl bg-muted/50 px-4 py-3 text-sm">
              <DetailRow label="ใบเสนอราคา">{serial}</DetailRow>
              <DetailRow label="ลูกค้า">{customer || "-"}</DetailRow>
              <DetailRow label="รวมทั้งสิ้น">{totalText}</DetailRow>
              <DetailRow label="หักมัดจำ">{depositText}</DetailRow>
              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2 mt-2">
                <span className="font-semibold">ยอดคงเหลือ</span>
                <span className="text-lg font-bold tabular-nums">{balanceText}</span>
              </div>
            </div>

            <p className="mt-3 text-center text-sm leading-6 text-muted-foreground">
              ระบบจะสร้างใบใน FlowAccount และส่ง LINE ให้ลูกค้าชำระเงิน ออกแล้วยกเลิกในระบบไม่ได้
            </p>

            {error && <p className="mt-3 text-center text-sm text-red-700">{error}</p>}

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              {/* autoFocus ที่ยกเลิก: กด Enter เผลอๆ จะไม่ส่ง */}
              <button type="button" autoFocus onClick={close} disabled={sending}
                className="min-h-11 rounded-xl border border-border bg-card px-4 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                ยกเลิก
              </button>
              <button type="button" onClick={send} disabled={sending}
                className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "กำลังออกใบ..." : "ยืนยันออกใบ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 1 บรรทัดในกล่องเทา: หัวข้อ (ซ้าย) ค่า (ขวา)
function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-semibold tabular-nums">{children}</span>
    </div>
  );
}
