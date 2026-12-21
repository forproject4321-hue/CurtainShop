"use client";
// ปุ่ม "ไม่ผ่าน · ให้ลูกค้าเซ็นใหม่" + กล่องพิมพ์ว่าต้องแก้อะไร (หน้ารายละเอียดใบสัญญา ตอนรอตรวจ)
//   กดปุ่ม → เปิดกล่อง → พิมพ์ข้อความ → กดส่ง → POST /api/admin/contracts/{id}/reject → รีเฟรชหน้า
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RotateCcw } from "lucide-react";

export function RejectContractButton({ contractId }: { contractId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);       // เปิดกล่องอยู่ไหม
  const [note, setNote] = useState("");          // ข้อความที่ให้ลูกค้าแก้
  const [sending, setSending] = useState(false); // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");        // ข้อความผิดพลาดจาก server · ไม่มี = ""

  // ปิดกล่อง + ล้างข้อความ (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    setNote("");
    setError("");
  }

  async function send() {
    if (note.trim() === "") return;
    setSending(true);
    setError("");
    const res = await fetch(`/api/admin/contracts/${contractId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) {
      setError(data.error ?? "ส่งไม่สำเร็จ");
      return;
    }
    setOpen(false);
    router.refresh(); // หน้าโหลดใหม่ → สถานะกลับเป็น "รอลูกค้าเซ็น" พร้อมข้อความที่ให้แก้
  }

  return (
    <>
      {/* สีเหลืองเข้ากับกล่อง "รอตรวจ" (เหมือนปุ่มดินสอในหน้าใบเสนอราคา) · มือถือกว้างเต็มแถบ */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-100 px-4 py-2.5 text-base font-semibold text-amber-800 cursor-pointer hover:bg-amber-200 sm:w-auto">
        <RotateCcw size={18} /> ไม่ผ่าน · ให้ลูกค้าเซ็นใหม่
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด (ท่าเดียวกับ SaveQuotationConfirm)
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="reject-contract-title"
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <RotateCcw size={20} />
            </div>
            <h2 id="reject-contract-title" className="text-center font-serif text-lg font-bold">ให้ลูกค้าเซ็นใหม่?</h2>
            <p className="mt-2 text-center text-sm leading-6 text-muted-foreground">
              ลูกค้าจะเห็นข้อความนี้ แล้วเซ็นส่งไฟล์ใหม่มาทับ
            </p>

            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} autoFocus
              placeholder="บอกลูกค้าว่าต้องแก้อะไร เช่น ยังไม่ได้เซ็นหน้า 2"
              className="mt-4 w-full rounded-xl border-2 border-border bg-card px-3 py-2 text-base focus:border-primary focus:outline-none" />

            {error && <p className="mt-2 text-center text-sm text-red-700">{error}</p>}

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={close} disabled={sending}
                className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                ยกเลิก
              </button>
              <button type="button" onClick={send} disabled={note.trim() === "" || sending}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground cursor-pointer transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "กำลังส่ง..." : "ส่งให้ลูกค้า"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
