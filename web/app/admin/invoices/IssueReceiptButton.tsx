"use client";
// ปุ่ม "ออกใบเสร็จ" + การ์ดตรวจข้อมูลก่อนออก (หน้ารายการใบแจ้งหนี้ เฉพาะใบที่จ่ายแล้วแต่ยังไม่มีใบเสร็จ)
//   กด 1 ครั้งได้ 2 ใบ: ใบกำกับภาษี + ใบเสร็จรับเงิน
//   กดปุ่ม → เปิดการ์ด → กดยืนยัน → POST /api/admin/receipts → การ์ดเปลี่ยนเป็น "ออกเอกสารแล้ว" → ปิดการ์ด → รีเฟรชหน้า
//   หน้าตาเดียวกับ ReceiveCashButton
import { useState } from "react";
import { Check, X } from "lucide-react";
import { baht } from "@/components/admin/ui";
import { useRouter } from "next/navigation";

type Props = {
  paymentId: number; // ใช้ยิง API
  serial: string;    // เลขที่ใบแจ้งหนี้ เช่น "BL202612230001"
  customer: string;  // ชื่อลูกค้า (จะไปอยู่บนใบกำกับภาษี)
  taxId: string;     // เลขผู้เสียภาษี · ลูกค้าไม่ได้ให้ไว้ = ""
  typeLabel: string; // งวด: มัดจำ / คงเหลือ
  amount: number;    // ยอดที่จ่ายแล้ว
  paidDate: string;  // วันที่รับเงิน เช่น "1 ม.ค. 70"
  payMethod: string; // เช่น "QR พร้อมเพย์"
};

export function IssueReceiptButton({ paymentId, serial, customer, taxId, typeLabel, amount, paidDate, payMethod }: Props) {
  const [open, setOpen] = useState(false); // เปิดการ์ดอยู่ไหม
  const [sending, setSending] = useState(false); // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");        // ข้อความผิดพลาดจาก server
  const [done, setDone] = useState(false);       // ออกเอกสารสำเร็จแล้ว
  const router = useRouter();

    async function send() {
    setSending(true);
    setError("");
    const response = await fetch("/api/admin/receipts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment_id: paymentId }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setSending(false);
    if (!response?.ok) {
      setError(data?.error ?? "ออกเอกสารไม่สำเร็จ กรุณาลองใหม่");
      return;
    }
    setDone(true);
  }

  // ปิดการ์ด (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    setError("");
    if (done) router.refresh(); // รีเฟรชตอนปิด ไม่งั้นการ์ดหายก่อนได้อ่าน
  }

  return (
    <>
      {/* เขียว = งานถัดไปที่แอดมินต้องทำ · มือถือ + iPad แนวตั้ง = เต็มความกว้างการ์ด */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-700 px-4 text-base font-semibold whitespace-nowrap text-white cursor-pointer hover:bg-emerald-800 lg:w-32">
        ออกใบเสร็จ
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 text-left whitespace-normal backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="issue-receipt-title"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            {done && (
              <div className="text-center" role="status">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700 text-white">
                  <Check size={34} strokeWidth={3} />
                </span>
                <h2 id="issue-receipt-title" className="mt-4 font-serif text-2xl font-bold">ออกเอกสารแล้ว</h2>
                <p className="mt-3 text-base font-semibold">ใบกำกับภาษีและใบเสร็จรับเงิน</p>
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
                    <h2 id="issue-receipt-title" className="font-serif text-xl font-bold">ออกใบกำกับภาษีและใบเสร็จ</h2>
                    <p className="text-sm text-muted-foreground tabular-nums">ใบแจ้งหนี้ {serial}</p>
                  </div>
                  <button type="button" onClick={close} aria-label="ปิด"
                    className="-mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground cursor-pointer hover:bg-muted hover:text-foreground">
                    <X size={20} />
                  </button>
                </div>

                <p className="mt-5 text-base font-semibold">ยอดที่ได้รับ</p>
                <p className="text-4xl font-bold text-emerald-700 tabular-nums">{baht(amount)}</p>

                {/* ข้อมูลที่จะไปอยู่บนเอกสาร ให้ตรวจก่อนออก */}
                <dl className="mt-5 space-y-3 border-t border-soft-line pt-5 text-base">
                  <DetailRow label="ลูกค้า">{customer}</DetailRow>
                  <DetailRow label="เลขผู้เสียภาษี">{taxId || "ไม่ได้ระบุ"}</DetailRow>
                  <DetailRow label="งวด">{typeLabel}</DetailRow>
                  <DetailRow label="วันที่รับเงิน">{paidDate}</DetailRow>
                  <DetailRow label="วิธีชำระเงิน">{payMethod}</DetailRow>
                </dl>

                {error && <p className="mt-4 text-center text-sm text-red-700">{error}</p>}
                <button type="button" onClick={send} disabled={sending}
                  className="mt-6 min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-base font-semibold text-white cursor-pointer transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {sending ? "กำลังออกเอกสาร..." : "ยืนยันออกเอกสาร"}
                </button>
                <p className="mt-3 text-center text-sm text-muted-foreground">กรุณาตรวจสอบข้อมูลลูกค้าให้ถูกต้อง</p>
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
