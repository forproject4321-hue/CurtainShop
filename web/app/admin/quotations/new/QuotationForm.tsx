"use client";
// ฟอร์มใบเสนอราคา (Use Case 12): แอดมินแก้ได้แค่ กว้าง / สูง / จำนวนหน้าต่างต่อห้อง
//   สร้าง = POST /api/admin/quotations, แก้ไข (Use Case 15 Alternate Flow) = PUT /api/admin/quotations/{id}
// สินค้า ราคาต่อหน่วย จำนวนห้อง และมัดจำ มาจากใบประเมินราคาและสินค้า แก้ไม่ได้
// แต่ละสินค้าเป็นการ์ดของตัวเอง ช่องกรอกใหญ่ มีป้ายบอกชัด และแสดงวิธีคิดเงินเป็นประโยค
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { baht, Card } from "@/components/admin/ui";
import { finalLineTotal, isAreaUnit, lineArea, lineTotal, missingSize, usesSize } from "@/lib/pricing";
import { ArrowRightLeft, MapPin, Trash2, Undo2 } from "lucide-react";
import { type Product, ProductPicker } from "./ProductPicker";
import { DeleteItemConfirm } from "./DeleteItemConfirm";
import { SaveQuotationConfirm } from "./SaveQuotationConfirm";

// item_id = price_estimate_item.item_id (สร้าง) หรือ quotation_item_id (แก้ไข)
type Item = {
  item_id: number;
  name: string; 
  price_unit: string; 
  unit_price: number;
  width: number | null; 
  height: number | null; 
  quantity: number; // quantity = หน้าต่างต่อห้อง
  room_name: string | null; // ห้องที่ลูกค้ากรอกใน LIFF เช่น "ห้องนอน - หน้าต่าง" (null = ไม่ระบุ) โชว์อย่างเดียว
  manual?: boolean; // ติ๊ก "ใส่ราคาเอง" (ไม่มี / false = ระบบคำนวณ)
  manual_total?: number | null; // ราคารวมของรายการที่แอดมินพิมพ์ (ช่องว่าง = null)
};

// ราคารวมของการ์ดนี้: ติ๊กใส่ราคาเอง = ราคาที่พิมพ์ / ไม่ติ๊ก = สูตร (finalLineTotal ใน lib/pricing.ts)
function itemTotal(item: Item): number {
  let manualTotal: number | null = null;
  if (item.manual) {
    manualTotal = item.manual_total ?? 0; // ติ๊กแล้วแต่ยังไม่พิมพ์ = 0 (ช่องจะขึ้นแดงอยู่แล้ว)
  }
  return finalLineTotal(item, item.price_unit, manualTotal);
}

// ปุ่มสลับวิธีคิดราคา: ระบบคำนวณ (เลือกอยู่ = สีเข้ม) / ใส่ราคาเอง (เลือกอยู่ = สีน้ำเงิน) / ไม่ได้เลือก = สีจาง
const METHOD_IDLE = "px-4 py-2 text-sm font-semibold text-muted-foreground bg-white cursor-pointer hover:bg-muted";
const METHOD_SYSTEM_ON = "px-4 py-2 text-sm font-semibold bg-foreground text-background cursor-pointer";
const METHOD_MANUAL_ON = "px-4 py-2 text-sm font-semibold bg-blue-700 text-white cursor-pointer";

// ติ๊กใส่ราคาเองแล้ว ราคาต้องมากกว่า 0 · ไม่ติ๊ก = ผ่านเสมอ
//   TODO ถามร้าน: เพดานราคาต่อรายการเท่าไหร่ (server ต้องตรวจซ้ำตอนทำ API)
function badManualTotal(item: Item): boolean {
  if (!item.manual) return false;
  return !(Number(item.manual_total) > 0);
}

// เรียงรายการตามห้อง เหมือนหน้า LIFF (groupByRoom ใน app/liff/estimate/page.tsx)
//   ห้องที่ใส่ก่อนขึ้นก่อน / "ไม่ระบุห้อง" ไว้ท้ายสุด · ใช้แค่ตอนแสดงผล ไม่มีผลกับราคา
//   เช่น [ม่าน A (ห้องนอน), ม่าน B (ไม่ระบุ), ราง C (ห้องนอน)] → [ม่าน A, ราง C, ม่าน B]
function sortByRoom(list: Item[]): Item[] {
  const rooms = [...new Set(list.map((item) => item.room_name).filter((room) => room !== null))];
  const sorted: Item[] = [];
  for (const room of rooms) {
    sorted.push(...list.filter((item) => item.room_name === room));
  }
  sorted.push(...list.filter((item) => item.room_name === null));
  return sorted;
}

// ประโยควิธีคิดราคาบนการ์ด (ตัวเลขมาจาก lib/pricing.ts ที่นี่แค่จัดเป็นข้อความ)
//   ผ้าม่าน หลา: กว้าง 2 สูง 2.5 1 บาน → "2 × 2.5 ม. × 1 หน้าต่าง = 5.03 หลา × ฿500.00"
//   ราง เมตร:   กว้าง 2.4 2 บาน    → "2.4 ม. × 2 บาน × ฿250.00"
//   อุปกรณ์ ชุด: 2 ชุด              → "2 ชุด × ฿6,500.00"
function priceSentence(item: Item): string {
  if (isAreaUnit(item.price_unit)) {
    const billed = lineArea(item, item.price_unit) ?? 0;
    return `${item.width ?? 0} × ${item.height ?? 0} ม. × ${item.quantity} หน้าต่าง = ${billed.toFixed(2)} ${item.price_unit} × ${baht(item.unit_price)}`;
  }
  if (usesSize(item.price_unit)) {
    return `${item.width ?? 0} ม. × ${item.quantity} บาน × ${baht(item.unit_price)}`;
  }
  return `${item.quantity} ${item.price_unit} × ${baht(item.unit_price)}`;
}

const VAT_RATE = 0.07;
const DEPOSIT_RATE = 0.5;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Mode = { kind: "create"; estimateId: number } 
| { kind: "edit"; quotationId: number; projectName: string };

// ผู้จัดทำ (แอดมินที่เข้าสู่ระบบ) และการขอใบกำกับภาษี (ลูกค้าแจ้งเอง) แสดงอย่างเดียว แก้ในฟอร์มไม่ได้
export function QuotationForm({ mode, initialItems, setCount, adminName, wantTaxInvoice, products }: {
  mode: Mode; 
  initialItems: Item[]; 
  setCount: number; 
  adminName?: string; 
  wantTaxInvoice?: boolean; 
  products: Product[];
}) {
  const router = useRouter();
  const editing = mode.kind === "edit";
  const [items, setItems] = useState<Item[]>(sortByRoom(initialItems));
  const [projectName, setProjectName] = useState(editing ? mode.projectName : "");
  const [saving, setSaving] = useState(false);
  const [pickingIndex, setPickingIndex] = useState<number | null>(null); // state เปลี่ยนสินค้า
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null); // state ลบสินค้า (การ์ดที่กำลังถามยืนยัน)
  const [confirmSave, setConfirmSave] = useState(false); // เปิดกล่องยืนยันก่อนบันทึกอยู่ไหม

  // ทุกห้องใช้รูปแบบเดียวกัน: ยอดรวม = (รวมทุกสินค้าต่อห้อง) x จำนวนห้อง (สูตรเดียวกับ API)
  const roomSubTotal = r2(items.reduce((sum, item) => sum + itemTotal(item), 0));
  const subTotal = r2(roomSubTotal * setCount);
  const vat = r2(subTotal * VAT_RATE);
  const total = r2(subTotal + vat);
  const depositAmount = r2(total * DEPOSIT_RATE);
  const badQty = (it: Item) => !Number.isInteger(it.quantity) || it.quantity < 1;

  // สีขอบการ์ด: กรอกผิด = แดง (สำคัญสุด) / ใส่ราคาเอง = น้ำเงิน / ปกติ = เทา
  function cardBorder(item: Item, sizeError: boolean): string {
    if (sizeError || badQty(item) || badManualTotal(item)) return "border-red-300";
    if (item.manual) return "border-blue-600";
    return "border-border";
  }

  // เลขรายการที่ใส่ราคาเอง เช่น [3] → สรุปยอดเขียน "มี 1 รายการที่ใส่ราคาเอง (รายการที่ 3)"
  const manualRows: number[] = [];
  items.forEach((item, index) => {
    if (item.manual) manualRows.push(index + 1);
  });
  const invalid = items.some((i) => missingSize(i, i.price_unit) || badQty(i) || badManualTotal(i));

  const update = (idx: number, patch: Partial<Item>) => setItems(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const num = (v: string) => (v === "" ? null : Number(v));

  async function save() {
    setSaving(true);
    // manual_total: ไม่ติ๊ก = null (ระบบคำนวณ) · TODO: API ยังไม่รับ ทำตอน port API (notes ข้อ 6)
    // room_name: ส่งต่อให้ API บันทึกลง quotation_item.room_name (เปลี่ยนสินค้าแล้วห้องยังเดิม)
    const sizes = items.map(({ item_id, width, height, quantity, room_name, manual, manual_total }) => ({
      width, height, quantity, item_id, room_name,
      manual_total: manual ? manual_total : null,
    }));
    const res = mode.kind === "create"
      ? await fetch("/api/admin/quotations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            estimate_id: mode.estimateId,
            items: sizes,
            project_name: projectName || undefined,
          }),
        })
      : await fetch(`/api/admin/quotations/${mode.quotationId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: sizes.map(({ item_id, ...s }) => ({ ...s, quotation_item_id: item_id })),
            project_name: projectName,
          }),
        });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return alert(data.error ?? "บันทึกไม่สำเร็จ");
    router.push(`/admin/quotations/${data.quotation.quotation_id}`);
    router.refresh();
  }
  // เอาสินค้าที่เลือกไปแทนในการ์ดที่กำลังเปลี่ยน ขนาดที่กรอกไว้อยู่เหมือนเดิม
  function handlePick(product: Product) {
    if (pickingIndex === null) return;
    update(pickingIndex, {
      name: product.name,
      price_unit: product.price_unit,
      unit_price: product.unit_price,
      manual: false, // ราคาที่ใส่เองเป็นของสินค้าเดิม เปลี่ยนสินค้าแล้วกลับไปให้ระบบคำนวณ
      manual_total: null,
    });
    setPickingIndex(null); // ปิด ProductPicker
  }

  // กดลบในกล่องยืนยัน → เอาการ์ดนั้นออกจากรายการ (ยังไม่หายจากฐานข้อมูลจนกว่าจะกดบันทึก)
  function handleDelete() {
    if (deletingIndex === null) return;
    // ทุกการ์ด ยกเว้นตัวที่จะลบ
    const remaining = items.filter((item, index) => index !== deletingIndex);
    setItems(remaining);
    setDeletingIndex(null); // ปิดกล่องยืนยัน
  }

  // กดเลือกผิด → เอาสินค้าเดิมของการ์ดนี้ (ตอนเปิดหน้า) กลับมา ขนาดที่กรอกไว้อยู่เหมือนเดิม
  function handleRestore(idx: number) {
    const original = initialItems.find((item) => item.item_id === items[idx].item_id);
    if (original === undefined) return;
    update(idx, {
      name: original.name,
      price_unit: original.price_unit,
      unit_price: original.unit_price,
      manual: false, // กลับไปให้ระบบคำนวณ (เหตุผลเดียวกับ handlePick)
      manual_total: null,
    });
  }

  const input = "w-full h-12 border-2 border-border rounded-xl px-3 text-lg font-mono bg-white focus:outline-none focus:border-primary";
  const error = "!border-red-500 bg-red-50";

  return (
    <>
      <Card title={setCount > 1 ? `รายการสินค้าต่อ 1 ชุด · ลูกค้ามี ${setCount} ชุด แบบเดียวกัน` : "รายการสินค้า"} size="lg">
        <div className="px-5 pb-5 space-y-3">
          {items.map((it, idx) => {
            // มีรายการไหนระบุห้อง = โชว์หัวข้อห้อง ตอนที่ห้องเปลี่ยนจากการ์ดก่อนหน้า (items เรียงตามห้องไว้แล้ว)
            //   ไม่มีเลย = การ์ดเรียงต่อกันแบบเดิม ไม่มีหัวข้อ
            const hasRooms = items.some((item) => item.room_name !== null);
            const newRoom = idx === 0 || items[idx - 1].room_name !== it.room_name;
            const isArea = isAreaUnit(it.price_unit);
            // ชื่อช่องจำนวน: ผ้าม่าน = หน้าต่าง / ราง = บาน (เหมือน mockup v2) / อื่นๆ = หน่วยของสินค้า
            let countLabel = `จำนวน (${it.price_unit})`;
            if (isArea) countLabel = "จำนวนหน้าต่าง";
            else if (usesSize(it.price_unit)) countLabel = "จำนวนบาน";
            const hasWidth = usesSize(it.price_unit); // ผ้าม่าน + ราง (เมตร) ต้องกรอกกว้าง / ชุด ชิ้น ไม่ต้อง
            const sizeError = missingSize(it, it.price_unit);
            // สินค้าเดิมของการ์ดนี้ตอนเปิดหน้า · ชื่อไม่ตรงกัน = ถูกเปลี่ยนสินค้าไปแล้ว
            // TODO: เพิ่ม product_id ใน Item แล้วเทียบด้วย product_id แทนชื่อ
            const original = initialItems.find((item) => item.item_id === it.item_id);
            const changed = original !== undefined && original.name !== it.name;
            return (
              <Fragment key={it.item_id}>
              {hasRooms && newRoom && (
                <p className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-base font-bold ${it.room_name ? "bg-primary/10 text-foreground" : "bg-muted text-muted-foreground"}`}>
                  <MapPin size={16} />{it.room_name ?? "ไม่ระบุห้อง"}
                </p>
              )}
              <div className={`rounded-xl border-2 p-4 ${cardBorder(it, sizeError)}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <div>
                    <p className="text-lg font-semibold">
                      <span className="text-muted-foreground mr-2">{idx + 1}.</span>{it.name}
                    </p>
                    <p className="text-sm text-muted-foreground">ราคา {baht(it.unit_price)} / {it.price_unit}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={saving}
                      className="flex items-center gap-1.5 border border-border text-foreground py-2 px-4 rounded-xl font-semibold cursor-pointer transition-colors hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed"
                      onClick={() => setPickingIndex(idx)}><ArrowRightLeft size={16} />เปลี่ยนสินค้า</button>
                    {/* เหลือการ์ดเดียว = ลบไม่ได้ (ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ) */}
                    <button type="button" disabled={saving || items.length === 1}
                      title={items.length === 1 ? "ต้องมีอย่างน้อย 1 รายการ" : undefined}
                      className="flex items-center gap-1.5 border border-red-200 text-red-600 py-2 px-4 rounded-xl font-semibold cursor-pointer transition-colors hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                      onClick={() => setDeletingIndex(idx)}><Trash2 size={16} />ลบ</button>
                  </div>
                </div>
                {/* ถูกเปลี่ยนสินค้า → บอกว่าเปลี่ยนจากอะไร + ปุ่มกลับไปใช้ของเดิม */}
                {changed && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span>เปลี่ยนจาก: {original.name}</span>
                    <button type="button" disabled={saving}
                      className="flex items-center gap-1 rounded-md px-2 py-1 font-semibold underline cursor-pointer hover:bg-amber-100 disabled:opacity-50"
                      onClick={() => handleRestore(idx)}>
                      <Undo2 size={14} />กลับไปใช้สินค้าเดิม
                    </button>
                  </div>
                )}
                 {pickingIndex === idx && (
                  <ProductPicker 
                    products={products}
                    rowNumber={idx+1}
                    currentName={it.name}
                    onPick={handlePick}
                    onClose={() => setPickingIndex(null)}
                  />
                  )}
                {/* ถามยืนยันก่อนลบ เฉพาะการ์ดที่กด "ลบ" (ท่าเดียวกับ ProductPicker) */}
                {deletingIndex === idx && (
                  <DeleteItemConfirm
                    rowNumber={idx + 1}
                    name={it.name}
                    onConfirm={handleDelete}
                    onCancel={() => setDeletingIndex(null)}
                  />
                )}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
                  {hasWidth && (
                    <label className="block">
                      <span className="text-base font-medium">กว้าง (เมตร)</span>
                      <input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00"
                        className={`${input} ${sizeError && !(Number(it.width) > 0) ? error : ""}`}
                        value={it.width ?? ""} onChange={(e) => update(idx, { width: num(e.target.value) })} />
                    </label>
                  )}
                  {/* สูง: เฉพาะผ้าม่าน (ราง คิดแค่กว้าง) */}
                  {isArea && (
                    <>
                      <label className="block">
                        <span className="text-base font-medium">สูง (เมตร)</span>
                        <input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00"
                          className={`${input} ${sizeError && !(Number(it.height) > 0) ? error : ""}`}
                          value={it.height ?? ""} onChange={(e) => update(idx, { height: num(e.target.value) })} />
                      </label>
                    </>
                  )}
                  <label className="block">
                    <span className="text-base font-medium">{countLabel}</span>
                    <input type="number" inputMode="numeric" min="1" step="1"
                      className={`${input} ${badQty(it) ? error : ""}`}
                      value={it.quantity} onChange={(e) => update(idx, { quantity: Number(e.target.value) })} />
                  </label>
                </div>

                {/* วิธีคิดราคา: มีเฉพาะผ้าม่าน (isAreaUnit) · ราง / อุปกรณ์ ระบบคิดเองเสมอ (design-mockups/quotation-new-v2 ข้อ 3) */}
                {isArea && (
                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-sm font-semibold">วิธีคิดราคา</span>
                    <div className="inline-flex overflow-hidden rounded-lg border-2 border-border">
                      <button type="button"
                        className={it.manual ? METHOD_IDLE : METHOD_SYSTEM_ON}
                        onClick={() => update(idx, { manual: false, manual_total: null })}>
                        ระบบคำนวณ
                      </button>
                      {/* กดใส่ราคาเอง = เริ่มจากราคาที่ระบบคิด ให้แก้ต่อได้เลย */}
                      <button type="button"
                        className={`border-l-2 border-border ${it.manual ? METHOD_MANUAL_ON : METHOD_IDLE}`}
                        onClick={() => update(idx, { manual: true, manual_total: it.manual_total ?? lineTotal(it, it.price_unit) })}>
                        ใส่ราคาเอง
                      </button>
                    </div>
                  </div>
                )}

                {/* ใส่ราคาเอง: ช่องราคารวม (สีน้ำเงิน) + ราคาที่ระบบคิดได้ (ขีดฆ่า) ไว้เทียบ */}
                {it.manual && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_1.4fr] items-end gap-3">
                    <label className="block">
                      <span className="text-sm font-semibold text-blue-700">ราคารวมของรายการนี้ (บาท)</span>
                      <input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00"
                        className={`${input} !border-blue-600 focus:!border-blue-700 ${badManualTotal(it) ? error : ""}`}
                        value={it.manual_total ?? ""}
                        onChange={(e) => update(idx, { manual_total: num(e.target.value) })} />
                    </label>
                    <p className="pb-1 text-sm leading-6 text-muted-foreground">
                      ระบบคิดได้ <s className="text-muted-foreground/70">{baht(lineTotal(it, it.price_unit))}</s>
                      {" "}({(lineArea(it, it.price_unit) ?? 0).toFixed(2)} {it.price_unit} × {baht(it.unit_price)}) · ใช้ราคาที่แอดมินใส่แทน
                      <br />
                      ราคาต่อหน่วยของสินค้าไม่เปลี่ยน
                    </p>
                  </div>
                )}

                {/* บรรทัดราคา: ปกติ = วิธีคิดเป็นประโยค / ใส่ราคาเอง = แถบน้ำเงิน "ใส่ราคาเอง" */}
                {it.manual ? (
                  <div className="mt-3 flex items-baseline justify-between gap-2 rounded-lg bg-blue-50 px-4 py-3">
                    <p className="text-base font-semibold text-blue-700">ใส่ราคาเอง</p>
                    <p className="text-xl font-bold font-mono">{baht(itemTotal(it))}</p>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 bg-muted/50 rounded-lg px-4 py-3">
                    <p className="text-base text-muted-foreground">
                      {priceSentence(it)}
                    </p>
                    <p className="text-xl font-bold font-mono">{baht(lineTotal(it, it.price_unit))}</p>
                  </div>
                )}
                {badManualTotal(it) && <p className="text-base text-red-600 mt-2">กรุณาใส่ราคารวมมากกว่า 0</p>}
                {sizeError && <p className="text-base text-red-600 mt-2">กรุณากรอกกว้างและสูงให้ครบ</p>}
                {badQty(it) && <p className="text-base text-red-600 mt-2">จำนวนต้องเป็นเลขเต็มตั้งแต่ 1 ขึ้นไป</p>}
              </div>
              </Fragment>
            );
          })}
          <p className="text-base text-muted-foreground">
            ราคาต่อหน่วยและจำนวนห้องมาจากใบประเมินราคาและข้อมูลสินค้า 
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="ข้อมูลเอกสาร" size="lg">
          <div className="px-5 pb-5 space-y-4 text-base">
            {!editing && <div>
              <span className="font-medium">ผู้จัดทำ</span>
              <p className="text-lg">{adminName ?? "-"}</p>
            </div>}
            <label className="block">
              <span className="font-medium">ชื่อโปรเจค / สถานที่ติดตั้ง (ไม่บังคับ)</span>
              <input className={`${input} font-sans`} value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="เช่น บ้านคุณสมชาย ห้องนอน" />
            </label>
            {/* แสดงเฉพาะเมื่อลูกค้าติ๊ก "ขอใบกำกับภาษี" ในใบประเมินราคา */}
            {!editing && wantTaxInvoice && <div>
              <span className="font-medium">ใบกำกับภาษี</span>
              <p className="text-lg">ลูกค้าขอใบกำกับภาษี</p>
            </div>}
          </div>
        </Card>

        <Card title="สรุปยอดเงิน" size="lg">
          <div className="px-5 pb-5 space-y-2 text-base">
            {setCount > 1 && <Row label="รวมต่อ 1 ชุด" value={baht(roomSubTotal)} />}
            {setCount > 1 && <Row label="จำนวนชุด" value={`× ${setCount}`} />}
            <Row label="ยอดรวมสินค้า" value={baht(subTotal)} />
            <Row label="ภาษีมูลค่าเพิ่ม (VAT 7%)" value={baht(vat)} />
            <div className="flex justify-between items-baseline border-t-2 border-border pt-3 mt-1">
              <span className="text-lg font-semibold">รวมทั้งสิ้น</span>
              <span className="text-3xl font-bold font-mono text-primary">{baht(total)}</span>
            </div>
            <Row label="มัดจำ 50% (ชำระก่อน)" value={baht(depositAmount)} />
            <Row label="คงเหลือ (ชำระหลังติดตั้ง)" value={baht(total - depositAmount)} />
            {manualRows.length > 0 && (
              <p className="text-sm text-blue-700 pt-1">
                มี {manualRows.length} รายการที่ใส่ราคาเอง (รายการที่ {manualRows.join(", ")})
              </p>
            )}
            {invalid && <p className="text-base text-red-600 pt-2">ยังกรอกข้อมูลไม่ครบ ดูช่องที่เป็นสีแดงด้านบน</p>}
            {/* กดแล้วถามยืนยันก่อน (ยังไม่บันทึก) */}
            <button type="button" onClick={() => setConfirmSave(true)} disabled={saving || !items.length || invalid}
              className="w-full mt-3 bg-primary text-primary-foreground py-4 rounded-xl text-lg font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed">
              {saving ? "กำลังบันทึก..." : editing ? "บันทึกการแก้ไข" : "บันทึกและสร้างใบเสนอราคา"}
            </button>
            {/* กดยืนยัน → ปิดกล่อง แล้วบันทึกจริง (ปุ่มด้านบนขึ้น "กำลังบันทึก..." แทน) */}
            {confirmSave && (
              <SaveQuotationConfirm
                editing={editing}
                total={total}
                deposit={depositAmount}
                onConfirm={() => { setConfirmSave(false); save(); }}
                onCancel={() => setConfirmSave(false)}
              />
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
