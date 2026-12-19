"use client";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useState } from "react";
import { pageRange } from "@/lib/pagination";
import { baht } from "@/components/admin/ui";

export type Product = {
    product_id: number;
    name: string;
    price_unit: string;   
    unit_price: number;    
    image_url: string | null; 
    category_name: string; 
    catalog_name: string;  
}

type Props = {
    products: Product[];                // รายการสินค้าทั้งหมดจากฐานข้อมูล
    rowNumber: number;                  // เลขรายการที่กำลังเปลี่ยน/เพิ่ม เริ่มที่ 1 เช่น 3 → "รายการที่ 3"
    currentName: string | null;         // ชื่อสินค้าเดิมของรายการนี้ ให้แอดมินเห็นว่ากำลังเปลี่ยนตัวไหน (null = เพิ่มสินค้าใหม่ ไม่มีของเดิม)
    onPick: (product: Product) => void; // บอกแม่ว่าเลือกสินค้าตัวนี้
    onClose: () => void;                // บอกแม่ให้ปิดหน้าต่าง (ไม่ได้เลือกอะไร)
}

const PICKER_PAGE_SIZE = 30; 

const ACTIVE_CHIP = "rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background cursor-pointer";
const IDLE_CHIP = "rounded-full bg-muted px-4 py-1.5 text-sm font-semibold text-muted-foreground cursor-pointer hover:bg-border";
// ปุ่ม ‹ › เปลี่ยนหน้า (ใส ไม่มีขอบ)
const PAGE_BUTTON = "flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function ProductPicker({ products, rowNumber, currentName, onPick, onClose }: Props) {
  
    const [keyword, setKeyword] = useState("");                    // คำที่พิมพ์ในช่องค้นหา
    const [page, setPage] = useState(1);                           // หน้าปัจจุบัน เริ่มที่ 1
    const [category, setCategory] = useState<string | null>(null); // หมวดที่เลือก (null = ทั้งหมด)

    const categories = [...new Set(products.map((product) => product.category_name))];

    //กรอง → คำนวณหน้า → ตัดเฉพาะหน้านี้ (ลำดับนี้ห้ามสลับ)
    const search = keyword.trim().toLowerCase();
    // สินค้าที่ผ่านทั้ง 2 เงื่อนไข: ชื่อมีคำค้น และ อยู่ในหมวดที่เลือก
    const matched = products.filter((product) => {
        const nameMatch = product.name.toLowerCase().includes(search);                 // ช่องค้นหาว่าง = ผ่านทุกตัว
        const categoryMatch = category === null || product.category_name === category; // "ทั้งหมด" = ผ่านทุกตัว
        return nameMatch && categoryMatch;
    });
    //{ page: 2, totalPages: 4, skip: 30, take: 30, from: 31, to: 60 }
    const range = pageRange(matched.length, page, PICKER_PAGE_SIZE);
    const showProducts = matched.slice(range.skip, range.skip + range.take);

    return (
        // พื้นหลังมืดเต็มจอ + กล่องตรงกลาง (หน้าต่างลอย)
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4">
            <div className="flex max-h-[92vh] sm:max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl">

                {/* บล็อก 1: หัว + ปุ่มปิด */}
                <div className="flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-6">
                    <div>
                        {/* หน้าต่างเดียวใช้ทั้งเพิ่มและเปลี่ยน (design-mockups/quotation-new-v2 ภาพที่ 2) */}
                        <h2 className="text-xl font-semibold">
                            {currentName === null ? "เพิ่มสินค้า" : "เปลี่ยนสินค้า"} รายการที่ {rowNumber}
                        </h2>
                        {currentName !== null && (
                            <p className="text-sm text-muted-foreground">ตอนนี้: {currentName}</p>
                        )}
                    </div>
                    <button type="button" aria-label="ปิด"
                        className="rounded-lg bg-muted p-2 cursor-pointer transition-colors hover:bg-border"
                        onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                {/* บล็อก 2: ช่องค้นหา */}
                <div className="px-4 pt-3 sm:px-6 sm:pt-4">
                    <label className="flex items-center gap-2 rounded-xl border-2 border-primary px-4 py-3">
                        <Search size={18} className="text-muted-foreground" />
                        {/* พิมพ์แล้วกลับไปหน้า 1 ให้เห็นผลแรกๆ ก่อน (setPage ต้องอยู่ใน onChange ถ้าเรียกตรงๆ ตอนวาด = วนไม่จบ) */}
                        <input type="search" placeholder="ค้นหาชื่อสินค้า..." className="w-full bg-transparent text-lg outline-none"
                            value={keyword}
                            onChange={(e) => {
                                setKeyword(e.target.value);
                                setPage(1);
                            }} />
                    </label>
                </div>

                {/* บล็อก 3: ปุ่มกรองหมวด · เปลี่ยนหมวดแล้วกลับหน้า 1 (เหตุผลเดียวกับช่องค้นหา) */}
                <div className="flex flex-wrap gap-2 px-4 py-3 sm:px-6 sm:py-4">
                    <button type="button"
                        className={category === null ? ACTIVE_CHIP : IDLE_CHIP}
                        onClick={() => { setCategory(null); setPage(1); }}>
                        ทั้งหมด
                    </button>
                    {categories.map((name) => (
                        <button key={name} type="button"
                            className={category === name ? ACTIVE_CHIP : IDLE_CHIP}
                            onClick={() => { setCategory(name); setPage(1); }}>
                            {name}
                        </button>
                    ))}
                </div>

                {/* บล็อก 4: รายการสินค้า (เลื่อนได้ในกล่อง) */}
                <div className="flex-1 divide-y divide-border overflow-y-auto border-t border-border">
                    {showProducts.map((product) => (
                        <div key={product.product_id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-6">
                            {/* มีรูป = โชว์รูป / ไม่มี = กล่อง "ไม่มีรูป" */}
                            {product.image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element -- รูปจาก R2 ยังไม่ได้ตั้ง next/image remotePatterns (เหมือนหน้า LIFF)
                                <img src={product.image_url} alt={product.name} loading="lazy"
                                    className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover" />
                            ) : (
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">ไม่มีรูป</div>
                            )}
                            <div className="min-w-0 flex-1 basis-40 sm:basis-0">
                                <p className="font-semibold">{product.name}</p>
                                <p className="text-sm text-muted-foreground">{product.catalog_name}</p>
                            </div>
                            <div className="ml-auto text-right sm:ml-0">
                                <p className="tabular-nums font-semibold">{baht(product.unit_price)}</p>
                                <p className="text-sm text-muted-foreground">/ {product.price_unit}</p>
                            </div>
                            
                            <button type="button"
                                className="rounded-lg bg-foreground px-5 py-2 font-semibold text-background cursor-pointer transition-opacity hover:opacity-90"
                                onClick={() => onPick(product)}>
                                เลือก
                            </button>
                        </div>
                    ))}
                </div>

                {/* บล็อก 5: จำนวนที่เจอ (ซ้าย) + เปลี่ยนหน้า (ขวา) */}
                {/* ในหน้าต่างเล็ก ใช้แค่ ‹ หน้า 3 / 4 › ไม่โชว์เลขหน้าเรียงยาว (หาของด้วยการพิมพ์ค้นหาอยู่แล้ว) */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-3 sm:gap-4 sm:px-6">
                    {/* "แสดง 31–60 จาก 100 รายการ" · ไม่เจอเลย → "ไม่พบสินค้า" */}
                    <p className="text-sm text-muted-foreground">
                        {matched.length === 0 ? "ไม่พบสินค้า" : (
                            <>แสดง <span className="tabular-nums">{range.from}–{range.to}</span> จาก <span className="tabular-nums">{matched.length}</span> รายการ</>
                        )}
                    </p>

                    {/* มีหน้าเดียว (เจอไม่เกิน 30 ตัว) ไม่ต้องมีปุ่มเปลี่ยนหน้า */}
                    {range.totalPages > 1 && (
                        <div className="flex items-center gap-1">
                            {/* หน้าแรก = ไม่มีหน้าก่อนหน้า กดไม่ได้ */}
                            <button type="button" aria-label="หน้าก่อนหน้า" className={PAGE_BUTTON}
                                disabled={range.page === 1}
                                onClick={() => setPage(range.page - 1)}>
                                <ChevronLeft size={18} />
                            </button>
                            <span className="min-w-20 text-center text-sm">
                                หน้า <span className="tabular-nums font-semibold">{range.page}</span>
                                <span className="text-muted-foreground"> / <span className="tabular-nums">{range.totalPages}</span></span>
                            </span>
                            {/* หน้าสุดท้าย = ไม่มีหน้าถัดไป กดไม่ได้ */}
                            <button type="button" aria-label="หน้าถัดไป" className={PAGE_BUTTON}
                                disabled={range.page === range.totalPages}
                                onClick={() => setPage(range.page + 1)}>
                                <ChevronRight size={18} />
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
