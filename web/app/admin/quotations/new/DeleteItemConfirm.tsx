"use client";
import { Trash2 } from "lucide-react";

type Props = {
    rowNumber: number;      // เลขรายการที่จะลบ เริ่มที่ 1 เช่น 3 → "รายการที่ 3"
    name: string;           // ชื่อสินค้าที่จะลบ ให้แอดมินเห็นว่าลบตัวไหน
    onConfirm: () => void;  // บอกแม่ว่ากดลบ
    onCancel: () => void;   // บอกแม่ว่ากดยกเลิก / กดพื้นหลังมืด
}

export function DeleteItemConfirm({ rowNumber, name, onConfirm, onCancel }: Props) {
    return (
        // กดพื้นหลังมืด = ยกเลิก
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            role="presentation"
            onClick={onCancel}>
            {/* กดในกล่องไม่ให้ทะลุไปโดนพื้นหลัง (ไม่งั้นกดตรงไหนก็ปิด) */}
            <div role="dialog" aria-modal="true" aria-labelledby="delete-item-title"
                className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"
                onClick={(event) => event.stopPropagation()}>

                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                    <Trash2 size={20} />
                </div>
                <h2 id="delete-item-title" className="text-center font-serif text-lg font-bold">
                    ลบรายการที่ {rowNumber}?
                </h2>
                <p className="mt-1.5 text-center text-sm leading-6 text-muted-foreground">
                    ต้องการลบ {name} 
                    <br />
                    ใช่หรือไม่
                    
                </p>

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                    {/* autoFocus ที่ยกเลิก: กด Enter เผลอๆ จะไม่ลบ */}
                    <button type="button" autoFocus
                        className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold cursor-pointer transition hover:bg-muted"
                        onClick={onCancel}>
                        ยกเลิก
                    </button>
                    <button type="button"
                        className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition hover:bg-red-700"
                        onClick={onConfirm}>
                        ลบ
                    </button>
                </div>
            </div>
        </div>
    )
}
