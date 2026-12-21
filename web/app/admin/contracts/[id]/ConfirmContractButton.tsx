"use client";
// ปุ่ม "ผ่าน · ยืนยันใบสัญญา" + หน้าต่างถามยืนยัน (หน้ารายละเอียดใบสัญญา ตอนรอตรวจ)
//   กดปุ่ม → เปิดหน้าต่าง → กดยืนยัน → POST /api/admin/contracts/{id}/confirm → รีเฟรชหน้า
//   ต้องถามก่อน เพราะยืนยันแล้วเปลี่ยนกลับไม่ได้ และลูกค้าได้ LINE ทันที
//   ท่าเดียวกับ RejectContractButton แต่ไม่ต้องพิมพ์ข้อความ
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";

export function ConfirmContractButton({ contractId }: { contractId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);       // เปิดหน้าต่างอยู่ไหม
  const [sending, setSending] = useState(false); // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");        // ข้อความผิดพลาดจาก server · ไม่มี = ""

  // ปิดหน้าต่าง (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    setError("");
  }

  async function send() {
    setSending(true);
    setError("");
    const res = await fetch(`/api/admin/contracts/${contractId}/confirm`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) {
      setError(data.error ?? "ยืนยันไม่สำเร็จ");
      return;
    }
    setOpen(false);
    router.refresh(); // หน้าโหลดใหม่ → สถานะเป็น "ตรวจสอบแล้ว" + แถบเขียว
  }

  return (
    <>
      {/* สีเขียว = ผ่าน (ตรงกับป้าย "ตรวจสอบแล้ว") · มือถือกว้างเต็มแถบ */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-base font-semibold text-white cursor-pointer hover:bg-emerald-800 sm:w-auto">
        <Check size={18} /> ผ่าน · ยืนยันใบสัญญา
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด (ท่าเดียวกับ RejectContractButton)
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="confirm-contract-title"
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Check size={22} />
            </div>
            <h2 id="confirm-contract-title" className="text-center font-serif text-lg font-bold">ยืนยันใบสัญญานี้?</h2>
            <p className="mt-2 text-center text-sm leading-6 text-muted-foreground">
              ตรวจแล้วว่าลูกค้าเซ็นครบทุกหน้า
            </p>

            {/* บอกก่อนกดว่าจะเกิดอะไรขึ้น */}
            <ul className="mt-4 list-disc space-y-1 rounded-xl bg-muted px-4 py-3 pl-8 text-sm leading-6">
              <li>ลูกค้าจะได้รับแจ้งทาง LINE</li>
              <li>ขั้นต่อไป: ออกใบแจ้งหนี้มัดจำได้</li>
              <li>ยืนยันแล้วเปลี่ยนกลับไม่ได้</li>
            </ul>

            {error && <p className="mt-3 text-center text-sm text-red-700">{error}</p>}

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={close} disabled={sending}
                className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                ยกเลิก
              </button>
              <button type="button" onClick={send} disabled={sending}
                className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "กำลังยืนยัน..." : "ยืนยัน"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
