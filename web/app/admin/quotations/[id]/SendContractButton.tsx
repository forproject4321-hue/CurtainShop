"use client";
// ปุ่ม "ส่งใบสัญญา" + กล่องเลือกไฟล์ PDF ที่ร้านเซ็นแล้ว (หน้ารายละเอียดใบเสนอราคา)
//   กดปุ่ม → เปิดกล่อง → เลือกไฟล์ → กดส่ง → POST /api/admin/contracts → รีเฟรชหน้า
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileSignature } from "lucide-react";

export function SendContractButton({ quotationId }: { quotationId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);           // เปิดกล่องอยู่ไหม
  const [file, setFile] = useState<File | null>(null); // ไฟล์ที่เลือก · ยังไม่เลือก = null
  const [previewUrl, setPreviewUrl] = useState<string | null>(null); // ลิงก์ชั่วคราวไว้โชว์ไฟล์ในเครื่องก่อนส่ง
  const [sending, setSending] = useState(false);     // กำลังส่งอยู่ (กันกดซ้ำ)
  const [error, setError] = useState("");            // ข้อความผิดพลาดจาก server · ไม่มี = ""

  // เลือกไฟล์ → สร้างลิงก์ชั่วคราว (blob:...) ไว้โชว์หน้าไฟล์ · ลิงก์เก่าคืนหน่วยความจำก่อน
  //   เลือก "สัญญา.pdf" → previewUrl = "blob:http://localhost:3000/..." · ยกเลิกเลือก → null
  function pickFile(next: File | null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(next ? URL.createObjectURL(next) : null);
  }

  // ปิดกล่อง + ล้างค่าที่เลือกไว้ (กำลังส่งอยู่ = ห้ามปิด)
  function close() {
    if (sending) return;
    setOpen(false);
    pickFile(null);
    setError("");
  }

  async function send() {
    if (!file) return;
    setSending(true);
    setError("");
    const form = new FormData();
    form.set("quotation_id", String(quotationId));
    form.set("file", file);
    const res = await fetch("/api/admin/contracts", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) {
      setError(data.error ?? "ส่งใบสัญญาไม่สำเร็จ");
      return;
    }
    setOpen(false);
    pickFile(null);
    router.refresh(); // หน้าโหลดใหม่ → กล่องแจ้งเปลี่ยนเป็น "ส่งใบสัญญาแล้ว"
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-3 text-base font-semibold text-white cursor-pointer hover:bg-emerald-700">
        <FileSignature size={18} /> ส่งใบสัญญา
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด (ท่าเดียวกับ SaveQuotationConfirm)
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="send-contract-title"
            // เลือกไฟล์แล้วกล่องกว้างขึ้นให้อ่านหน้าไฟล์ได้ · สูงเกินจอ = เลื่อนในกล่อง
            className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl ${previewUrl ? "max-w-2xl" : "max-w-sm"}`}
            onClick={(event) => event.stopPropagation()}>

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <FileSignature size={20} />
            </div>
            <h2 id="send-contract-title" className="text-center font-serif text-lg font-bold">ส่งใบสัญญาให้ลูกค้า?</h2>
            <p className="mt-2 text-center text-sm leading-6 text-muted-foreground">
              แนบไฟล์ PDF ที่ร้านเซ็นแล้ว (ไม่เกิน 4 MB) ลูกค้าจะเซ็นแล้วส่งกลับมา
            </p>

            {/* ช่องเลือกไฟล์ · เลือกแล้วโชว์ชื่อไฟล์ + หน้าไฟล์ให้ตรวจก่อนส่ง · กดอีกทีเปลี่ยนไฟล์ได้ */}
            <label className="mt-4 block cursor-pointer rounded-xl border-2 border-dashed border-border px-4 py-4 text-center text-sm hover:bg-muted/50">
              <input type="file" accept="application/pdf" className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)} />
              {file ? <span className="font-semibold break-all">{file.name}</span> : <span className="text-muted-foreground">กดเพื่อเลือกไฟล์ PDF</span>}
            </label>

            {previewUrl && (
              // #view=FitH = หน้ากระดาษเต็มความกว้างกรอบ (ไม่งั้นหน้าเล็กมีพื้นดำเหลือเยอะ)
              <iframe src={`${previewUrl}#view=FitH`} title="ตัวอย่างใบสัญญา" className="mt-3 h-[55vh] w-full rounded-xl border border-soft-line" />
            )}

            {error && <p className="mt-3 text-center text-sm text-red-700">{error}</p>}

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={close} disabled={sending}
                className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                ยกเลิก
              </button>
              <button type="button" onClick={send} disabled={!file || sending}
                className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "กำลังส่ง..." : "ส่งใบสัญญา"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
