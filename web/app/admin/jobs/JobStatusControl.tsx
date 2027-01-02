"use client";
// แถบเลือกสถานะงานในหน้ารายการงาน
//   หน้าตา: ป้ายมีจุดสี + ▾ กดแล้วเมนูเด้งลงมา (แบบเดียวกับ components/admin/EstimateContactControl.tsx)
//   เลือกได้เฉพาะขั้นถัดไปตาม lib/status-rules.ts ข้ามขั้น/ย้อนกลับไม่ได้
//   เลือกแล้วเปิดการ์ดยืนยันก่อน เพราะเปลี่ยนแล้วย้อนไม่ได้ และลูกค้าจะได้ LINE
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ClipboardCheck } from "lucide-react";
import { JOB_STATUS } from "@/components/admin/ui";
import { canTransition, job as jobFlow } from "@/lib/status-rules";

// ตัวเลือกในเมนู เรียงตามขั้นของงาน · dot = สีจุดหน้าข้อความ (สีเดียวกับ JOB_STATUS)
const OPTIONS = [
  { value: "pending", dot: "bg-amber-500" },
  { value: "in_progress", dot: "bg-blue-600" },
  { value: "completed", dot: "bg-emerald-600" },
  { value: "closed", dot: "bg-stone-400" },
];

const MENU_WIDTH = 224;  // px ต้องเท่ากับ w-56 ข้างล่าง
const MENU_HEIGHT = 190; // px ความสูงเมนู 4 ตัวเลือกโดยประมาณ (ไว้ดูว่าใต้ปุ่มมีที่พอไหม)
const SCREEN_GAP = 8;    // px เว้นจากขอบจอ

type Props = {
  jobId: number;       // ใช้ยิง API
  status: string;      // สถานะตอนนี้
  serial: string;      // เลขที่ใบเสนอราคา
  customer: string;
  projectName: string; // ไม่มี = ""
};

export function JobStatusControl({ jobId, status, serial, customer, projectName }: Props) {
  // ตำแหน่งเมนูบนจอ (null = ปิดอยู่) · ไม่วางในตาราง เพราะกล่องตารางจะตัดเมนูของแถวล่างสุด
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [nextStatus, setNextStatus] = useState(""); // สถานะที่เลือกไว้ รอยืนยัน · "" = ไม่ได้เปิดการ์ด
  const buttonRef = useRef<HTMLButtonElement>(null);
  const titleId = `job-${jobId}-title`;
  const [sending, setSending] = useState(false); // ยิง API เปลี่ยนสถานะอยู่
  const [error, setError] = useState("");         // ข้อความผิดพลาดจาก API
  const [done, setDone] = useState(false);       // เปลี่ยนสำเร็จแล้ว การ์ดโชว์ผลแทนปุ่มยืนยัน
  const router = useRouter();

  // เลื่อนหน้า/ย่อขยายจอ = ปิดเมนู (ไม่งั้นเมนูลอยค้างผิดที่)
  useEffect(() => {
    if (!menuPosition) return;
    function closeMenu() {
      setMenuPosition(null);
    }
    window.addEventListener("scroll", closeMenu, true); // true = จับการเลื่อนของทุกกล่อง ไม่ใช่แค่หน้า
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
    };
  }, [menuPosition]);

  function openMenu() {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();

    // ปกติอยู่ใต้ปุ่ม · แถวล่างสุดของจอที่ไม่พอ = เด้งขึ้นข้างบนแทน
    let top = rect.bottom + 6;
    if (top + MENU_HEIGHT > window.innerHeight) top = rect.top - MENU_HEIGHT - 6;
    // มือถือปุ่มอยู่ชิดขวา → ขยับซ้ายไม่ให้เมนูล้นจอ
    const maxLeft = window.innerWidth - MENU_WIDTH - SCREEN_GAP;
    setMenuPosition({ top, left: Math.min(rect.left, maxLeft) });
  }

  function chooseStatus(value: string) {
    setMenuPosition(null);
    setNextStatus(value); // เปิดการ์ดยืนยัน
  }

   async function send() {
    setSending(true);
    setError("");
    const response = await fetch(`/api/admin/jobs/${jobId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nextStatus: nextStatus }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setSending(false);
    if (!response?.ok) {
      setError(data?.error ?? "เปลี่ยนสถานะไม่สำเร็จ กรุณาลองใหม่");
      return;
    }
    setDone(true); // ยังไม่รีเฟรช ไม่งั้นงานย้ายแท็บ การ์ดหายก่อนได้อ่าน
  }

  function closeCard() {
    if (sending) return; // ยิง API อยู่ = ห้ามปิด
    setError("");
    setNextStatus("");
    if (done) {
      setDone(false);
      router.refresh(); // โหลดข้อมูลหน้าใหม่ งานจะย้ายไปแท็บที่ถูกต้อง
    }
  }

  // เลือกสถานะนี้ได้ไหม: ("completed" ตอนงานเป็น in_progress) → true · ("completed" ตอนเป็น pending) → false
  //   closed เลือกเองไม่ได้ ระบบปิดงานให้หลังออกใบเสร็จงวดคงเหลือ
  function canChoose(value: string): boolean {
    if (value === "closed") return false;
    return canTransition(jobFlow, status, value);
  }

  const currentDot = OPTIONS.find((option) => option.value === status)?.dot;

  return (
    // หยุดคลิกไม่ให้ไหลขึ้นไปที่แถว (แถวกดแล้วเปิดใบเสนอราคา)
    <div className="inline-block" onClick={(event) => event.stopPropagation()}>
      <button ref={buttonRef} type="button" onClick={openMenu}
        aria-haspopup="menu" aria-expanded={menuPosition !== null}
        aria-label={`สถานะงาน: ${JOB_STATUS[status][0]} (กดเพื่อเปลี่ยน)`}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-soft-line bg-card px-3 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors hover:bg-muted lg:min-h-9">
        <span className={`h-2 w-2 rounded-full ${currentDot}`} />
        {JOB_STATUS[status][0]}
        <ChevronDown size={15} className="text-muted-foreground" />
      </button>

      {menuPosition && (
        <>
          {/* พื้นที่ใสเต็มจอ: กดข้างนอกเมนู = ปิด */}
          <div className="fixed inset-0 z-40" onClick={() => setMenuPosition(null)} />
          <div role="menu" style={{ top: menuPosition.top, left: menuPosition.left }}
            className="fixed z-50 w-56 rounded-xl bg-card p-1.5 shadow-popover">
            {OPTIONS.map((option) => (
              // ขั้นที่เลือกไม่ได้ = สีจาง กดไม่ได้ (ยังโชว์ไว้ให้เห็นว่างานมีกี่ขั้น)
              <button key={option.value} type="button" role="menuitemradio"
                aria-checked={option.value === status}
                disabled={!canChoose(option.value)}
                onClick={() => chooseStatus(option.value)}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm ${
                  option.value === status ? "bg-row-hover font-semibold" : "enabled:cursor-pointer enabled:hover:bg-muted disabled:opacity-40"
                }`}>
                <span className={`h-2 w-2 rounded-full ${option.dot}`} />
                <span className="flex-1">{JOB_STATUS[option.value][0]}</span>
                {option.value === status && <Check size={15} className="text-primary" />}
              </button>
            ))}
          </div>
        </>
      )}

      {nextStatus !== "" && (
        // กดพื้นหลังมืด = ปิด
        <div className="fixed inset-0 z-50 flex cursor-default items-center justify-center bg-black/40 p-4 text-left whitespace-normal backdrop-blur-[2px]"
          role="presentation" onClick={closeCard}>
          {/* หน้าตาเดียวกับ app/admin/quotations/new/SaveQuotationConfirm.tsx */}
          <div role="dialog" aria-modal="true" aria-labelledby={titleId}
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            {/* เปลี่ยนสำเร็จ: บอกว่างานไปอยู่แท็บไหน */}
            {done && (
              <div className="text-center" role="status">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-700 text-white">
                  <Check size={24} strokeWidth={3} />
                </div>
                <h2 id={titleId} className="font-serif text-lg font-bold">เปลี่ยนสถานะแล้ว</h2>
                <p className="mt-3 text-sm font-semibold">{serial} {customer}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  งานนี้อยู่ในแท็บ &quot;{JOB_STATUS[nextStatus][0]}&quot; แล้ว
                </p>
                <button type="button" autoFocus onClick={closeCard}
                  className="mt-6 min-h-11 w-full rounded-xl px-4 text-sm font-semibold bg-emerald-700 text-white  cursor-pointer transition hover:bg-emerald-800">
                  เสร็จสิ้น
                </button>
              </div>
            )}

            {!done && (
              <>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ClipboardCheck size={20} />
                </div>
                <h2 id={titleId} className="text-center font-serif text-lg font-bold">
                  เปลี่ยนสถานะงาน
                </h2>

                {/* ข้อมูลงานให้ตรวจอีกรอบ กันเลือกผิดแถว */}
                <div className="mt-4 space-y-1 rounded-xl bg-muted/50 px-4 py-3 text-sm">
                  <DetailRow label="ใบเสนอราคา">{serial}</DetailRow>
                  <DetailRow label="ลูกค้า">{customer || "-"}</DetailRow>
                  {projectName !== "" && <DetailRow label="โครงการ">{projectName}</DetailRow>}
                  <DetailRow label="สถานะตอนนี้">{JOB_STATUS[status][0]}</DetailRow>
                  <DetailRow label="เปลี่ยนเป็น">{JOB_STATUS[nextStatus][0]}</DetailRow>
                </div>

                <p className="mt-3 text-center text-sm leading-6 text-muted-foreground">
                  ระบบจะส่ง LINE แจ้งลูกค้าทันที และเปลี่ยนกลับไม่ได้
                </p>

                {error && <p className="mt-3 text-center text-sm text-red-700">{error}</p>}

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                  {/* autoFocus ที่ยกเลิก: กด Enter เผลอๆ จะไม่ส่ง */}
                  <button type="button" autoFocus onClick={closeCard} disabled={sending}
                    className="min-h-11 rounded-xl border border-border bg-card px-4 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                    ยกเลิก
                  </button>
                  <button type="button" onClick={send} disabled={sending}
                    className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                    {sending ? "กำลังบันทึก..." : "ยืนยัน"}
                  </button>
                </div>
              </>
            )}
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
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}
