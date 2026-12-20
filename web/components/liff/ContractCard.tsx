"use client";
// ใบสัญญาซื้อขายฝั่งลูกค้า: เปิดอ่าน PDF ที่ร้านส่ง -> เซ็น -> ส่งไฟล์ (PDF / รูปถ่าย) กลับ -> รอร้านตรวจสอบ
//   ร้านส่งกลับ = แสดงสิ่งที่ต้องแก้ แล้วส่งใหม่ได้ · สถานะดูจาก status
import { useState } from "react";
import { FileText, Upload } from "lucide-react";
import { thDate } from "@/components/admin/ui";
import { useApi } from "@/components/liff/LiffProvider";
import { Panel, Tag } from "@/components/liff/ui";

export type Contract = {
  contract_id: number; created_at: string; file_url: string; signed_file_url: string | null; signed_at: string | null;
  status: string;              // pending = รอเซ็น · signed = รอร้านตรวจ · accepted = ร้านยืนยันแล้ว
  review_note: string | null;  // ร้านส่งกลับให้เซ็นใหม่ · ไม่มี = null
  qt_serial: string | null;
};

export function ContractCard({ c, onChange }: { c: Contract; onChange: () => void }) {
  const api = useApi();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null); // ลิงก์ชั่วคราว (blob:) ไว้โชว์หน้าเอกสารก่อนส่ง · ไม่ได้เลือก = null
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waitingSign = c.status === "pending";

  // เลือกไฟล์: รับเฉพาะ PDF (ร้านปริ้นได้ขนาดเท่ากันทุกใบ)
  //   "เซ็นแล้ว.pdf" → เก็บไฟล์ · "เซ็นแล้ว.jpg" → ไม่รับ + บอก error
  function pickFile(next: File | null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl); // คืนหน่วยความจำของลิงก์เก่า
    if (next && next.type !== "application/pdf") {
      setError("กรุณาเลือกไฟล์ PDF");
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    setError(null);
    setFile(next);
    setPreviewUrl(next ? URL.createObjectURL(next) : null);
  }

  // เปิดไฟล์ในเบราว์เซอร์ของเครื่อง (Safari / Chrome) แบบเดียวกับ DocButton
  //   ไม่เปิดในเบราว์เซอร์ของ LINE เพราะในนั้นดาวน์โหลด PDF ไม่ได้ (ลูกค้าต้องโหลดไปเซ็น)
  async function openFile(url: string) {
    const { default: liff } = await import("@line/liff");
    liff.openWindow({ url, external: true });
  }

  async function send() {
    if (!file) return;
    setLoading(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    try {
      await api(`/api/liff/contracts/${c.contract_id}/signed`, { method: "POST", body: form });
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel className={`space-y-3 ${waitingSign ? "border-2 border-amber-300" : ""}`}>
      <div className="flex justify-between items-start gap-2">
        <div>
          <p className="text-lg font-semibold">ใบสัญญาซื้อขาย</p>
          <p className="text-sm text-muted-foreground">ใบเสนอราคา {c.qt_serial ?? "-"} · {thDate(c.created_at)}</p>
        </div>
        {c.status === "accepted" && <Tag tone="emerald">ร้านยืนยันแล้ว</Tag>}
        {c.status === "signed" && <Tag tone="blue">รอร้านตรวจสอบ</Tag>}
        {c.status === "pending" && <Tag tone="amber">{c.review_note ? "ต้องแก้ไข" : "รอเซ็น"}</Tag>}
      </div>

      {/* เปิดไฟล์ที่ร้านส่ง (R2) */}
      <button type="button" onClick={() => openFile(c.file_url)}
        className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold bg-muted text-foreground">
        <FileText size={20} /> เปิดอ่านใบสัญญา
      </button>

      {waitingSign && (
        <>
          {c.review_note && (
            <p className="text-base bg-red-50 text-red-800 rounded-xl px-3 py-2">ร้านแจ้งให้แก้ไข: {c.review_note}</p>
          )}
          <label className="block text-base">
            <span className="text-muted-foreground">เซ็นชื่อแล้ว ส่งไฟล์ PDF กลับมา</span>
            <input type="file" accept="application/pdf" onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-base file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-muted file:font-medium" />
          </label>
          {/* หน้าเอกสารย่อพอดีจอ (ไม่ใช้ไลบรารี):
                มือถือแสดง PDF ตามขนาดกระดาษจริง สั่งย่อไม่ได้ → ทำกรอบให้กว้าง 250% ให้ PDF พอดีกรอบ
                แล้วย่อทั้งกรอบลงเหลือ 40% (250% × 0.4 = 100% พอดีความกว้างการ์ด) ไม่ต้องเลื่อนซ้ายขวา
                #toolbar=0 = ซ่อนแถบเครื่องมือ · #view=FitH = หน้ากระดาษเต็มความกว้าง (Chrome / Edge) */}
          {previewUrl && (
            <div className="relative h-72 w-full overflow-hidden rounded-xl border border-border bg-white">
              <iframe src={`${previewUrl}#toolbar=0&view=FitH`} title="ตัวอย่างใบสัญญาที่จะส่ง"
                className="absolute left-0 top-0 h-[250%] w-[250%] origin-top-left scale-[0.4]" />
            </div>
          )}
          {/* ชื่อไฟล์ + ขนาด ให้ดูก่อนกดส่ง */}
          {file && (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 px-3 py-3">
              <FileText size={28} className="shrink-0 text-red-600" />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{file.name}</p>
                <p className="text-sm text-muted-foreground">PDF · {fileSize(file.size)}</p>
              </div>
            </div>
          )}
          {error && <p className="text-base text-red-700">{error}</p>}
          <button onClick={send} disabled={!file || loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold bg-primary text-primary-foreground disabled:opacity-50">
            <Upload size={20} /> {loading ? "กำลังส่ง..." : "ส่งใบสัญญาที่เซ็นแล้ว"}
          </button>
        </>
      )}

      {/* เปิดไฟล์ที่ลูกค้าเซ็นส่งมา (R2) */}
      {c.signed_file_url && (
        <button type="button" onClick={() => openFile(c.signed_file_url!)}
          className="block w-full text-center text-base text-primary underline">
          ดูไฟล์ที่ส่งไป
        </button>
      )}
    </Panel>
  );
}

// ขนาดไฟล์อ่านง่าย: 850 → "850 B" · 245760 → "240 KB" · 1572864 → "1.5 MB"
function fileSize(bytes: number): string {
  const KB = 1024;
  const MB = 1024 * 1024;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  if (bytes >= KB) return `${Math.round(bytes / KB)} KB`;
  return `${bytes} B`;
}
