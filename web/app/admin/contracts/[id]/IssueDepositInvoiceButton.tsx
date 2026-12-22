"use client";
// ปุ่ม "ออกใบแจ้งหนี้มัดจำ" + หน้าต่างถามยืนยัน (หน้ารายละเอียดใบสัญญา หลังตรวจผ่านแล้ว)
//   กดปุ่ม → เปิดหน้าต่าง → กดยืนยัน → POST /api/admin/invoices → รีเฟรชหน้า
//   ต้องถามก่อน เพราะออกแล้วยกเลิกในระบบไม่ได้ (FA upgrade ใบเสนอราคาซ้ำไม่ได้) และลูกค้าได้ LINE ทันที
//   หน้าตาเดียวกับ ConfirmContractButton
import { useState } from "react";
import { ReceiptText } from "lucide-react";
import { useRouter } from "next/navigation";

export function IssueDepositInvoiceButton({ quotationId, depositText }: {
  quotationId: number; // ใบเสนอราคาที่จะออกใบแจ้งหนี้ (route รับ quotation_id ไม่ใช่ contract_id)
  depositText: string; // ยอดมัดจำที่แสดงในหน้าต่าง เช่น "฿5,350.00"
}) {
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
      const res = await fetch(`/api/admin/invoices`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quotation_id:quotationId, type:"deposit" })
    });
      const data = await res.json().catch(() => ({}));
      setSending(false);
      if (!res.ok) {
        setError(data.error ?? "สร้างใบแจ้งหนี้ไม่สำเร็จ");
        return;
      }
      setOpen(false);
      router.refresh(); // หน้าโหลดใหม่ 
    }


  return (
    <>
      {/* สีหลักของร้าน = งานถัดไปที่แอดมินต้องทำ · มือถือกว้างเต็มแถบ */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-base font-semibold text-primary-foreground cursor-pointer hover:opacity-90 sm:w-auto">
        <ReceiptText size={18} /> ออกใบแจ้งหนี้มัดจำ
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด 
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="issue-invoice-title"
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ReceiptText size={22} />
            </div>
            <h2 id="issue-invoice-title" className="text-center font-serif text-lg font-bold">ออกใบแจ้งหนี้มัดจำ?</h2>
            <p className="mt-2 text-center text-sm leading-6 text-muted-foreground">
              ยอดมัดจำ <span className="font-semibold text-foreground">{depositText}</span>
            </p>

            {/* บอกก่อนกดว่าจะเกิดอะไรขึ้น */}
            <ul className="mt-4 list-disc space-y-1 rounded-xl bg-muted px-4 py-3 pl-8 text-sm leading-6">
              <li>สร้างใบแจ้งหนี้ใน FlowAccount</li>
              <li>ลูกค้าจะได้รับแจ้งทาง LINE ให้ชำระเงิน</li>
              <li>ออกแล้วยกเลิกในระบบไม่ได้</li>
            </ul>

            
            {error && <p className="mt-3 text-center text-sm text-red-700">{error}</p>} 

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={close}
                className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted disabled:opacity-50">
                ยกเลิก
              </button>
              
              <button type="button" onClick={send} disabled={sending}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground cursor-pointer transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? "กำลังออกใบแจ้งหนี้..." : "ออกใบแจ้งหนี้"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
