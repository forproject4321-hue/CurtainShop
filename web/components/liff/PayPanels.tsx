"use client";
// หน้าตาแต่ละช่วงของการชำระเงิน (แสดงผลอย่างเดียว ไม่ยิง API)
//   คนเรียก: app/liff/payments/[id]/page.tsx
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Loader2, Mail, QrCode, Store } from "lucide-react";
import { baht } from "@/components/admin/ui";
import { Panel } from "@/components/liff/ui";

const MAIN_BUTTON = "w-full min-h-14 rounded-xl bg-primary text-primary-foreground text-lg font-semibold flex items-center justify-center gap-2 disabled:opacity-50";

// ช่วงที่ 1: ยังไม่มี QR → ปุ่มขอ QR
export function RequestQrPanel({ busy, onRequest }: { busy: boolean; onRequest: () => void }) {
  return (
    <section className="space-y-3">
      <button onClick={onRequest} disabled={busy} className={MAIN_BUTTON}>
        <QrCode size={24} aria-hidden="true" />
        {busy ? "กำลังสร้าง QR..." : "ชำระด้วย QR พร้อมเพย์"}
      </button>
      <Panel className="flex items-start gap-3 text-base text-muted-foreground">
        <Store size={22} className="shrink-0 mt-0.5" aria-hidden="true" />
        <p>ต้องการจ่ายเงินสด แจ้งเจ้าหน้าที่ของร้านได้เลย</p>
      </Panel>
    </section>
  );
}

// ยังไม่มีอีเมล → ขอ QR ไม่ได้ (Stripe บังคับ)
export function NeedEmailPanel() {
  return (
    <Panel className="space-y-4 border-2 border-amber-300 bg-amber-50 text-amber-900">
      <p className="flex items-center gap-2 text-lg font-semibold"><Mail size={22} aria-hidden="true" /> เพิ่มอีเมลก่อนชำระด้วย QR</p>
      <p className="text-base">ระบบชำระเงินต้องใช้อีเมลของคุณ เพิ่มครั้งเดียว ใช้ได้ทุกครั้ง</p>
      <Link href="/liff/profile" className={MAIN_BUTTON}>ไปเพิ่มอีเมล</Link>
    </Panel>
  );
}

// ยังไม่รู้ผล (หมดเวลาพอดี หรือจ่ายแล้วแต่ Stripe ยังแจ้งมาไม่ถึง) → บอกให้รอ ไม่ให้จ่ายซ้ำ
export function CheckingPanel() {
  return (
    <Panel className="py-10 text-center space-y-3">
      <Loader2 size={44} className="mx-auto animate-spin text-primary" aria-hidden="true" />
      <p className="text-xl font-semibold">กำลังตรวจสอบการชำระเงิน</p>
      <p className="text-base text-muted-foreground">กรุณารอสักครู่ ยังไม่ต้องชำระซ้ำ</p>
    </Panel>
  );
}

// ช่วงที่ 2: มี QR รอสแกน · หมดเวลาแล้วแต่ยังไม่รู้ผล = กำลังตรวจสอบ (ลูกค้าอาจเพิ่งจ่าย ห้ามให้สแกนซ้ำ)
export function QrPanel({ qrImage, amount, expiresAt }: { qrImage: string; amount: number; expiresAt: string }) {
  const secondsLeft = useSecondsLeft(expiresAt);

  if (secondsLeft === 0) return <CheckingPanel />;

  // เหลือไม่ถึง 1 นาที = ตัวแดง
  let timeColor = "text-foreground";
  if (secondsLeft < 60) timeColor = "text-red-700";

  return (
    <Panel className="space-y-4 text-center">
      <p className="text-lg font-semibold">สแกน QR เพื่อชำระเงิน</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- รูป QR จาก Stripe เป็น SVG ไม่ต้องย่อขนาด */}
      <img src={qrImage} alt="QR พร้อมเพย์" className="mx-auto w-full max-w-64 aspect-square object-contain rounded-xl border border-border bg-white p-2" />
      <p className={`text-lg font-semibold tabular-nums ${timeColor}`}>QR หมดอายุใน {clockText(secondsLeft)}</p>
      <ol className="text-left text-base text-muted-foreground list-decimal pl-6 space-y-1">
        <li>บันทึกภาพหน้าจอ แล้วเปิดแอปธนาคาร</li>
        <li>เลือกสแกน QR จากรูปภาพ</li>
        <li>ตรวจยอด <strong className="text-foreground">{baht(amount)}</strong> แล้วกดชำระ</li>
      </ol>
      <p className="flex items-center justify-center gap-2 text-base text-muted-foreground" role="status">
        <Loader2 size={18} className="animate-spin" aria-hidden="true" /> รอการชำระเงิน หน้านี้จะเปลี่ยนให้เอง
      </p>
    </Panel>
  );
}

// ช่วงที่ 3: QR หมดอายุ → ขอใหม่
export function ExpiredPanel({ busy, onRequest }: { busy: boolean; onRequest: () => void }) {
  return (
    <Panel className="space-y-4 text-center">
      <Clock size={48} className="mx-auto text-amber-700" aria-hidden="true" />
      <p className="text-xl font-semibold">QR หมดอายุแล้ว</p>
      <p className="text-base text-muted-foreground">ภาพ QR เดิมใช้ไม่ได้แล้ว กรุณาขอใหม่</p>
      <button onClick={onRequest} disabled={busy} className={MAIN_BUTTON}>{busy ? "กำลังสร้าง QR..." : "ขอ QR ใหม่"}</button>
    </Panel>
  );
}

// ช่วงที่ 4: ชำระแล้ว
export function PaidPanel({ type }: { type: string }) {
  let nextText = "ร้านได้รับยอดคงเหลือแล้ว ขอบคุณที่ใช้บริการ";
  if (type === "deposit") nextText = "ร้านได้รับค่ามัดจำแล้ว เจ้าหน้าที่จะติดต่อนัดวันติดตั้ง";
  return (
    <Panel className="space-y-4 text-center border-2 border-emerald-300 bg-emerald-50 text-emerald-900">
      <CheckCircle2 size={56} className="mx-auto text-emerald-700" aria-hidden="true" />
      <p className="text-2xl font-bold">ชำระเงินเรียบร้อย</p>
      <p className="text-base">{nextText}</p>
      <Link href="/liff/documents?type=invoices" className="flex min-h-14 items-center justify-center rounded-xl bg-emerald-700 text-lg font-semibold text-white">กลับไปหน้าเอกสาร</Link>
    </Panel>
  );
}

// วินาทีที่เหลือ นับลงทุก 1 วินาที เช่น อีก 9 นาที 5 วิ → 545 · หมดแล้ว → 0
function useSecondsLeft(expiresAt: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const millisecondsLeft = new Date(expiresAt).getTime() - now;
  return Math.max(0, Math.floor(millisecondsLeft / 1000));
}

// 545 → "9:05"
function clockText(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const restSeconds = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${restSeconds}`;
}
