"use client";
import { FileCheck } from "lucide-react";
import { baht } from "@/components/admin/ui";

type Props = {
    editing: boolean;       // true = แก้ไขใบเดิม / false = สร้างใบใหม่ (ข้อความต่างกัน)
    total: number;          // รวมทั้งสิ้น (รวม VAT) ให้แอดมินดูอีกรอบก่อนกด
    deposit: number;        // มัดจำ
    onConfirm: () => void;  // บอกแม่ว่ากดยืนยัน
    onCancel: () => void;   // บอกแม่ว่ากดยกเลิก / กดพื้นหลังมืด
}

export function SaveQuotationConfirm({ editing, total, deposit, onConfirm, onCancel }: Props) {
    return (
        // กดพื้นหลังมืด = ยกเลิก
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            role="presentation"
            onClick={onCancel}>
            {/* กดในกล่องไม่ให้ทะลุไปโดนพื้นหลัง (ไม่งั้นกดตรงไหนก็ปิด) */}
            <div role="dialog" aria-modal="true" aria-labelledby="save-quotation-title"
                className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
                onClick={(event) => event.stopPropagation()}>

                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <FileCheck size={20} />
                </div>
                <h2 id="save-quotation-title" className="text-center font-serif text-lg font-bold">
                    {editing ? "บันทึกการแก้ไข?" : "สร้างใบเสนอราคา?"}
                </h2>

                {/* ยอดเงินให้ตรวจอีกรอบ */}
                <div className="mt-4 space-y-1 rounded-xl bg-muted/50 px-4 py-3 text-sm">
                    <div className="flex justify-between">
                        <span className="text-muted-foreground">รวมทั้งสิ้น</span>
                        <span className="font-mono font-semibold">{baht(total)}</span>
                    </div>
                    <div className="flex justify-between">
                        <span className="text-muted-foreground">มัดจำ</span>
                        <span className="font-mono">{baht(deposit)}</span>
                    </div>
                </div>

                <p className="mt-3 text-center text-sm leading-6 text-muted-foreground">
                    {editing
                        ? "ระบบจะแก้เอกสารใน FlowAccount และส่ง LINE ให้ลูกค้าตรวจสอบอีกครั้ง"
                        : "ระบบจะออกเลขเอกสารใน FlowAccount และส่ง LINE แจ้งลูกค้าทันที"}
                </p>

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                    {/* autoFocus ที่ยกเลิก: กด Enter เผลอๆ จะไม่ส่ง */}
                    <button type="button" autoFocus
                        className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted"
                        onClick={onCancel}>
                        ยกเลิก
                    </button>
                    <button type="button"
                        className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground cursor-pointer transition hover:opacity-90"
                        onClick={onConfirm}>
                        {editing ? "บันทึกและส่ง" : "สร้างและส่ง"}
                    </button>
                </div>
            </div>
        </div>
    )
}
