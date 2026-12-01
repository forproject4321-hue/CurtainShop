"use client";
// ปุ่ม "ดูเอกสาร": ขอลิงก์จาก /api/liff/documents/... แล้วเปิดหน้าเอกสาร FlowAccount ในเบราว์เซอร์ของเครื่อง (ดู/ดาวน์โหลด PDF)
import { useState } from "react";
import { FileText } from "lucide-react";
import { useApi } from "@/components/liff/LiffProvider";

// onError = หน้าที่เรียกใช้แสดงข้อความเอง (ปุ่มจะไม่แสดง error ใต้ปุ่ม)
export function DocButton({ docType, recordId, label = "ดูเอกสาร", onError }: {
  docType: string; recordId: string | number | null; label?: string; onError?: (message: string) => void;
}) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!recordId) return null;

  async function open() {
    setBusy(true); setError(null); onError?.("");
    try {
      const { link } = await api<{ link: string }>(`/api/liff/documents/${docType}/${recordId}/link`);
      // เปิดหน้าแชร์ของ FlowAccount ในเบราว์เซอร์ของเครื่อง (Safari / Chrome)
      //   ไม่เปิดในเบราว์เซอร์ของ LINE เพราะในนั้นกดดาวน์โหลด PDF ไม่ได้
      const { default: liff } = await import("@line/liff");
      liff.openWindow({ url: link, external: true });
    } catch (e) {
      if (onError) onError((e as Error).message);
      else setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div>
      <button onClick={open} disabled={busy}
        className="w-full flex items-center justify-center gap-2 bg-card border-2 border-primary/60 text-primary shadow-sm rounded-xl py-2.5 text-base font-semibold active:bg-primary/10 disabled:opacity-50">
        <FileText size={18} /> {busy ? "กำลังเปิด..." : label}
      </button>
      {error && <p className="text-sm text-red-700 mt-1.5 text-center">{error}</p>}
    </div>
  );
}
