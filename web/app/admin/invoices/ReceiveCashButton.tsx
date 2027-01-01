"use client";
// ปุ่ม "รับเงินสด" + การ์ดรับชำระเงิน (หน้ารายการใบแจ้งหนี้)
//   กดปุ่ม → เปิดการ์ด → กดยืนยัน → POST /api/admin/invoices/{id}/cash
//   → การ์ดเปลี่ยนเป็น "รับเงินแล้ว" → ปิดการ์ด → รีเฟรชหน้า
//   ต้องถามก่อน เพราะรับแล้วย้อนกลับไม่ได้ และลูกค้าได้ LINE ทันที
import { useState } from "react";
import { Check, X } from "lucide-react";
import { baht } from "@/components/admin/ui";
import { InvoiceStatusPill } from "@/components/admin/InvoiceStatusPill";
import { useRouter } from "next/navigation";

type Props = {
  serial: string;     // เลขที่ใบแจ้งหนี้ เช่น "BL202612220003"
  customer: string;   // ชื่อลูกค้า
  typeLabel: string;  // งวด: มัดจำ / คงเหลือ
  status: string;     // ป้าย: waiting / overdue
  amount: number;     // ยอดเต็มของใบ (แก้ไม่ได้)
  adminName: string;  // แอดมินที่ login อยู่ = คนรับเงิน
  invoiceId: number;  // ใช้ยิง API
};

export function ReceiveCashButton({ serial, customer, typeLabel, status, amount, adminName, invoiceId }: Props) {
  const [open, setOpen] = useState(false); // เปิดการ์ดอยู่ไหม
  const [sending, setSending] = useState(false); // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");        // ข้อความผิดพลาดจาก server
  const [done, setDone] = useState(false);       // รับเงินสำเร็จแล้ว = โชว์หน้า "รับเงินแล้ว"
  const router = useRouter();

  async function send() {
    setSending(true);
    setError("");
    const response = await fetch(`/api/admin/invoices/${invoiceId}/cash`, { method: "POST" }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setSending(false);
    if (!response?.ok) {
      setError(data?.error ?? "รับเงินไม่สำเร็จ กรุณาลองใหม่");
      return;
    }
    setDone(true);
  }

  // ปิดการ์ด (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    setError("");
    // รีเฟรชตอนปิด ไม่ใช่ตอนรับเงินสำเร็จ เพราะพอใบเป็น "ชำระแล้ว" ปุ่มนี้หายไปจากหน้า การ์ดจะหายตามก่อนได้อ่าน
    if (done) router.refresh();
  }

  return (
    <>
      {/* ขอบเขียวพื้นขาว = ทางเลือก (ลูกค้าจ่าย QR เองก็ได้) ต่างจาก "ออกใบเสร็จ" ที่เขียวทึบ = ต้องทำ
          มือถือ + iPad แนวตั้ง = เต็มความกว้างการ์ด */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-emerald-700 px-4 text-base font-semibold whitespace-nowrap text-emerald-700 cursor-pointer hover:bg-emerald-50 lg:w-32">
        รับเงินสด
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 text-left whitespace-normal backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="receive-cash-title"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            {done && (
              <div className="text-center" role="status">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700 text-white">
                  <Check size={34} strokeWidth={3} />
                </span>
                <h2 id="receive-cash-title" className="mt-4 font-serif text-2xl font-bold">รับเงินแล้ว</h2>
                <p className="mt-2 text-4xl font-bold text-emerald-700 tabular-nums">{baht(amount)}</p>
                <p className="mt-3 text-base font-semibold">{customer}</p>
                <p className="text-sm text-muted-foreground tabular-nums">ใบแจ้งหนี้ {serial}</p>
                <button type="button" onClick={close}
                  className="mt-6 min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-base font-semibold text-white cursor-pointer hover:bg-emerald-800">
                  เสร็จสิ้น
                </button>
              </div>
            )}

            {!done && (
              <>
                {/* หัวการ์ด: ชื่อ + เลขที่ใบ · ปุ่มปิด */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="receive-cash-title" className="font-serif text-xl font-bold">รับชำระเงิน</h2>
                    <p className="text-sm text-muted-foreground tabular-nums">ใบแจ้งหนี้ {serial}</p>
                  </div>
                  <button type="button" onClick={close} aria-label="ปิด"
                    className="-mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground cursor-pointer hover:bg-muted hover:text-foreground">
                    <X size={20} />
                  </button>
                </div>

                <p className="mt-5 text-base font-semibold">ยอดที่ต้องชำระ</p>
                <p className="text-4xl font-bold text-emerald-700 tabular-nums">{baht(amount)}</p>

                {/* รายละเอียดให้ตรวจก่อนกด กันรับเงินผิดใบ */}
                <dl className="mt-5 space-y-3 border-t border-soft-line pt-5 text-base">
                  <DetailRow label="ลูกค้า">{customer}</DetailRow>
                  <DetailRow label="งวด">{typeLabel}</DetailRow>
                  <DetailRow label="วิธีชำระเงิน">เงินสด</DetailRow>
                  <DetailRow label="สถานะ"><InvoiceStatusPill status={status} /></DetailRow>
                  <DetailRow label="ผู้รับเงิน">{adminName}</DetailRow>
                </dl>

                {error && <p className="mt-4 text-center text-sm text-red-700">{error}</p>}
                <button type="button" onClick={send} disabled={sending}
                  className="mt-6 min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-base font-semibold text-white cursor-pointer transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {sending ? "กำลังบันทึก..." : "ยืนยันรับเงินสด"}
                </button>
                <p className="mt-3 text-center text-sm text-muted-foreground">กรุณาตรวจสอบยอดเงินให้ครบถ้วน</p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// 1 บรรทัดในการ์ด: หัวข้อ (ซ้าย) · ค่า (ขวา)
function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}
