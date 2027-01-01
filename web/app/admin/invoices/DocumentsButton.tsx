"use client";
// ปุ่ม "ดูเอกสาร" + การ์ดรวมเอกสารของเงินก้อนนี้ (หน้ารายการใบแจ้งหนี้ เฉพาะใบที่ออกใบเสร็จแล้ว)
//   มี 3 ใบ: ใบแจ้งหนี้ + ใบกำกับภาษี + ใบเสร็จรับเงิน · กด "เปิดดู" = เปิดใบใน FlowAccount แท็บใหม่
//   ถ้ามีแก้ไข/ยกเลิกเอกสารในอนาคต ใส่เพิ่มในการ์ดนี้ ไม่ต้องเพิ่มปุ่มในตาราง
import { useState } from "react";
import { Eye, X } from "lucide-react";
import { baht } from "@/components/admin/ui";

type Props = {
  serial: string;        // เลขที่ใบแจ้งหนี้ เช่น "BL2026110008"
  customer: string;      // ชื่อลูกค้า
  amount: number;        // ยอดที่จ่าย
  paidDate: string;      // วันที่รับเงิน เช่น "4 พ.ย. 69"
  payMethod: string;     // เช่น "QR พร้อมเพย์"
  invoiceLink: string;   // ลิงก์เปิดใบแจ้งหนี้ (ลิงก์ทุกอัน: ไม่มีใบใน FlowAccount = "")
  taxSerial: string;     // เลขที่ใบกำกับภาษี เช่น "INV2026110007"
  taxLink: string;
  receiptSerial: string; // เลขที่ใบเสร็จ เช่น "RE2026110007"
  receiptLink: string;
};

export function DocumentsButton({ serial, customer, amount, paidDate, payMethod, invoiceLink, taxSerial, taxLink, receiptSerial, receiptLink }: Props) {
  const [open, setOpen] = useState(false); // เปิดการ์ดอยู่ไหม

  function close() {
    setOpen(false);
  }

  return (
    <>
      {/* ขอบเทา = ไม่มีอะไรต้องทำแล้ว แค่เปิดดู (ปุ่มเขียวคืองานที่ยังต้องทำ) */}
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-base font-semibold whitespace-nowrap cursor-pointer hover:bg-muted lg:w-32">
        <Eye size={18} /> ดูเอกสาร
      </button>

      {open && (
        // กดพื้นหลังมืด = ปิด
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 text-left whitespace-normal backdrop-blur-[2px]"
          role="presentation" onClick={close}>
          <div role="dialog" aria-modal="true" aria-labelledby="documents-title"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}>

            {/* หัวการ์ด: ชื่อ · ปุ่มปิด */}
            <div className="flex items-start justify-between gap-3">
              <h2 id="documents-title" className="font-serif text-xl font-bold">เอกสารการชำระเงิน</h2>
              <button type="button" onClick={close} aria-label="ปิด"
                className="-mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground cursor-pointer hover:bg-muted hover:text-foreground">
                <X size={20} />
              </button>
            </div>

            <p className="mt-5 text-base font-semibold">{customer}</p>
            <p className="text-4xl font-bold text-emerald-700 tabular-nums">{baht(amount)}</p>
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">ชำระเมื่อ {paidDate} {payMethod}</p>

            <div className="mt-5 divide-y divide-soft-line border-t border-soft-line">
              <DocumentRow name="ใบแจ้งหนี้" serial={serial} link={invoiceLink} />
              <DocumentRow name="ใบกำกับภาษี" serial={taxSerial} link={taxLink} />
              <DocumentRow name="ใบเสร็จรับเงิน" serial={receiptSerial} link={receiptLink} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// 1 เอกสาร: ชื่อ + เลขที่ (ซ้าย) · ปุ่มเปิดดู (ขวา)
function DocumentRow({ name, serial, link }: { name: string; serial: string; link: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 last:pb-0">
      <div>
        <p className="text-base font-semibold">{name}</p>
        <p className="text-sm text-muted-foreground tabular-nums">{serial}</p>
      </div>
      {link !== "" && (
        <a href={link} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-base font-medium hover:bg-muted">
          <Eye size={18} /> เปิดดู
        </a>
      )}
    </div>
  );
}
