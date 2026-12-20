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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null); // ลิงก์ชั่วคราวไว้โชว์ไฟล์ก่อนส่ง · ไม่ได้เลือก = null
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waitingSign = c.status === "pending";

  // เลือกไฟล์ → สร้างลิงก์ชั่วคราว (blob:...) ไว้โชว์หน้าไฟล์ · ลิงก์เก่าคืนหน่วยความจำก่อน
  //   เลือก "เซ็นแล้ว.jpg" → previewUrl = "blob:..." · ยกเลิกเลือก → null
  function pickFile(next: File | null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(next ? URL.createObjectURL(next) : null);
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

      {/* เปิดไฟล์ที่ร้านส่ง (R2) ในหน้าใหม่ */}
      <a href={c.file_url} target="_blank" rel="noreferrer"
        className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold bg-muted text-foreground">
        <FileText size={20} /> เปิดอ่านใบสัญญา
      </a>

      {waitingSign && (
        <>
          {c.review_note && (
            <p className="text-base bg-red-50 text-red-800 rounded-xl px-3 py-2">ร้านแจ้งให้แก้ไข: {c.review_note}</p>
          )}
          <label className="block text-base">
            <span className="text-muted-foreground">เซ็นชื่อแล้ว ส่งไฟล์ PDF หรือรูปถ่ายกลับมา</span>
            <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-base file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-muted file:font-medium" />
          </label>
          {/* ตัวอย่างไฟล์ที่เลือก ให้ดูก่อนกดส่ง: รูป → ย่อสูงไม่เกิน 256px ไม่ยืดรูปเล็ก · PDF → เปิดในกรอบ */}
          {previewUrl && file && (file.type === "application/pdf" ? (
            // #view=FitH = ให้ตัวอ่าน PDF ขยายหน้ากระดาษเต็มความกว้างกรอบ (ไม่งั้นหน้าเล็กมีพื้นดำเหลือเยอะ)
            // aspect 1:1.414 = สัดส่วนกระดาษ A4 → กรอบสูงพอดีหนึ่งหน้า
            <iframe src={`${previewUrl}#view=FitH`} title="ตัวอย่างไฟล์ที่จะส่ง" className="aspect-[1/1.414] w-full rounded-xl border border-border" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- ไฟล์ในเครื่อง (blob:) ใช้ next/image ไม่ได้
            <img src={previewUrl} alt="ตัวอย่างไฟล์ที่จะส่ง" className="mx-auto max-h-64 max-w-full rounded-xl border border-border" />
          ))}
          {error && <p className="text-base text-red-700">{error}</p>}
          <button onClick={send} disabled={!file || loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-lg font-semibold bg-primary text-primary-foreground disabled:opacity-50">
            <Upload size={20} /> {loading ? "กำลังส่ง..." : "ส่งใบสัญญาที่เซ็นแล้ว"}
          </button>
        </>
      )}

      {/* เปิดไฟล์ที่ลูกค้าเซ็นส่งมา (R2) ในหน้าใหม่ */}
      {c.signed_file_url && (
        <a href={c.signed_file_url} target="_blank" rel="noreferrer"
          className="block w-full text-center text-base text-primary underline">
          ดูไฟล์ที่ส่งไป
        </a>
      )}
    </Panel>
  );
}
