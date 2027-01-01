"use client";
// ฟอร์มใบเสนอราคา (Use Case 12): แอดมินแก้ได้ กว้าง / สูง / จำนวนหน้าต่างต่อห้อง / จำนวนชุด
//   สร้าง = POST /api/admin/quotations, แก้ไข (Use Case 15 Alternate Flow) = PUT /api/admin/quotations/{id}
// ราคาต่อหน่วยและมัดจำ มาจากข้อมูลสินค้า แก้ไม่ได้ · จำนวนชุดเริ่มจากใบประเมิน แก้ได้
// แต่ละสินค้าเป็นการ์ดของตัวเอง ช่องกรอกใหญ่ มีป้ายบอกชัด และแสดงวิธีคิดเงินเป็นประโยค
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { baht, Card } from "@/components/admin/ui";
import { isAreaUnit, lineArea, lineTotal, missingSize, sizeText, usesSize } from "@/lib/pricing";
import { splitVat } from "@/lib/documents";
import { MAX_ROOMS } from "@/lib/room";
import { cleanEstimateBuyer, estimateBuyerErrors, type EstimateBuyer } from "@/components/liff/BuyerInfo";
import { BuyerFields } from "./BuyerFields";
import { ArrowRightLeft, MapPin, Plus, Trash2, Undo2 } from "lucide-react";
import { type Product, ProductPicker } from "./ProductPicker";
import { DeleteItemConfirm } from "./DeleteItemConfirm";
import { SaveQuotationConfirm } from "./SaveQuotationConfirm";

// item_id = price_estimate_item.item_id (สร้าง) หรือ quotation_item_id (แก้ไข)
//   ติดลบ = ยังไม่มีในฐานข้อมูล: แถวรางมาตรฐาน (new/page.tsx) หรือการ์ดที่กด "เพิ่มสินค้า" (added = true)
type Item = {
  item_id: number;
  product_id: number; // สินค้าของการ์ดนี้ (เปลี่ยนตามปุ่มเปลี่ยน/เพิ่มสินค้า) server เอาไปหาราคาจริงในตาราง product
  name: string; 
  price_unit: string; 
  unit_price: number;
  width: number | null; 
  height: number | null; 
  quantity: number; // quantity = หน้าต่างต่อห้อง
  room_name: string | null; // ห้องที่ลูกค้ากรอกใน LIFF เช่น "ห้องนอน - หน้าต่าง" (null = ไม่ระบุ) โชว์อย่างเดียว
  added?: boolean; // true = แอดมินกด "เพิ่มสินค้า" ในหน้านี้ ไม่ได้มาจากใบประเมิน (โชว์ป้าย "เพิ่มใหม่")
};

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
//   ผ้าม่าน หลา: กว้าง 2 สูง 2.5 1 บาน → "กว้าง 2 × สูง 2.5 ม. × 1 หน้าต่าง = 5.03 หลา × ฿500.00"
//   ราง เมตร:   กว้าง 2.4 2 บาน    → "กว้าง 2.4 ม. × 2 บาน = 4.80 เมตร × ฿950.00"
//   อุปกรณ์ ชุด: 2 ชุด              → "2 ชุด × ฿6,500.00"
function priceSentence(item: Item): string {
  const billed = lineArea(item, item.price_unit) ?? 0;
  const size = sizeText(item.width, item.height, item.price_unit);
  if (isAreaUnit(item.price_unit)) {
    return `${size} × ${item.quantity} หน้าต่าง = ${billed.toFixed(2)} ${item.price_unit} × ${baht(item.unit_price)}`;
  }
  if (usesSize(item.price_unit)) {
    return `${size} × ${item.quantity} บาน = ${billed.toFixed(2)} ${item.price_unit} × ${baht(item.unit_price)}`;
  }
  return `${item.quantity} ${item.price_unit} × ${baht(item.unit_price)}`;
}

const DEPOSIT_RATE = 0.5;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Mode = { kind: "create"; estimateId: number } 
| { kind: "edit"; quotationId: number; projectName: string; buyer: EstimateBuyer }; // buyer = ข้อมูลลูกค้าบนเอกสาร (details.customer)

// ผู้จัดทำ (แอดมินที่เข้าสู่ระบบ) และการขอใบกำกับภาษี (ลูกค้าแจ้งเอง) แสดงอย่างเดียว แก้ในฟอร์มไม่ได้
export function QuotationForm({ mode, initialItems, setCount: initialSetCount, adminName, products, discount: initialDiscount = 0 }: {
  mode: Mode;
  initialItems: Item[];
  setCount: number; // ค่าเริ่มต้นของช่องจำนวนชุด
  adminName?: string;
  products: Product[];
  discount?: number; // ส่วนลดเดิม (หน้าแก้ไข = quotation.discount_amount) ไม่ส่งมา = 0
}) {
  const router = useRouter();
  const editing = mode.kind === "edit";
  const [items, setItems] = useState<Item[]>(sortByRoom(initialItems));
  const [projectName, setProjectName] = useState(editing ? mode.projectName : "");
  const [setCount, setSetCount] = useState(initialSetCount); // จำนวนชุด (ค่าเริ่มต้น = ใบประเมิน / ใบเดิม)
  // ข้อมูลลูกค้าบนเอกสาร: แก้ได้เฉพาะหน้าแก้ไข (เช่น ลูกค้าแจ้งว่าเขียนชื่อผิด) · หน้าสร้างใช้ข้อมูลจากใบประเมิน
  //   กฎตรวจเดียวกับฟอร์มที่ลูกค้ากรอกตอนส่งใบประเมิน (estimateBuyerErrors) หน้าตาแบบแอดมิน (BuyerFields)
  const [buyer, setBuyer] = useState<EstimateBuyer | null>(editing ? mode.buyer : null);
  const [saving, setSaving] = useState(false);
  const [pickingIndex, setPickingIndex] = useState<number | null>(null); // state เปลี่ยนสินค้า
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null); // state ลบสินค้า (การ์ดที่กำลังถามยืนยัน)
  const [adding, setAdding] = useState(false); // เปิดหน้าต่างเพิ่มสินค้าอยู่ไหม
  const [confirmSave, setConfirmSave] = useState(false); // เปิดกล่องยืนยันก่อนบันทึกอยู่ไหม
  const [discount, setDiscount] = useState(initialDiscount); // ส่วนลดทั้งใบ (บาท) ไม่ลด = 0

  // ทุกห้องใช้รูปแบบเดียวกัน: ยอดรวม = (รวมทุกสินค้าต่อห้อง) x จำนวนห้อง (สูตรเดียวกับ API)
  //   ราคาร้านรวม VAT แล้ว → ไม่บวก VAT เพิ่ม แค่แยกออกมาโชว์
  const roomSubTotal = r2(items.reduce((sum, item) => sum + lineTotal(item, item.price_unit), 0));
  const fullTotal = r2(roomSubTotal * setCount); // ราคาเต็มก่อนหักส่วนลด
  // ยอดที่ลูกค้าจ่ายจริง: VAT และมัดจำคิดจากยอดนี้
  //   เช่น ราคาเต็ม 10,700 ลด 700 → 10,000 · VAT = 10,000 × 7/107 = 654.21 · มัดจำ = 5,000
  const total = r2(fullTotal - discount);
  const { beforeVat, vat } = splitVat(total);
  const depositAmount = r2(total * DEPOSIT_RATE);
  const badQty = (it: Item) => !Number.isInteger(it.quantity) || it.quantity < 1;

  // สีขอบการ์ด: กรอกผิด = แดง / ปกติ = เทา
  function cardBorder(item: Item, sizeError: boolean): string {
    if (sizeError || badQty(item)) return "border-red-300";
    return "border-soft-line";
  }

  // จำนวนชุด: เลขเต็ม 1–MAX_ROOMS (server ตรวจซ้ำใน lib/quotation-rules.ts)
  const badSetCount = !Number.isInteger(setCount) || setCount < 1 || setCount > MAX_ROOMS;
  // ข้อมูลลูกค้าที่ผิด แยกตามช่อง เช่น { phone: "เบอร์มือถือต้องเป็น..." } · ครบและถูก = {} · หน้าสร้าง = {}
  let buyerErrors: Record<string, string> = {};
  if (buyer !== null) {
    buyerErrors = estimateBuyerErrors(buyer);
  }
  const badBuyer = Object.keys(buyerErrors).length > 0;
  // ส่วนลด: ตั้งแต่ 0 และต้องน้อยกว่าราคาเต็ม (ลดจนเหลือ 0 บาทไม่ได้) · server ต้องตรวจซ้ำ
  //   ราคาเต็ม 10,700: ลด 0 / 700 ✓ · ลด -5 / 10,700 / 12,000 ✗
  const badDiscount = !Number.isFinite(discount) || discount < 0 || discount >= fullTotal;
  const invalid = badSetCount || badBuyer || badDiscount || items.some((i) => missingSize(i, i.price_unit) || badQty(i));

  const update = (idx: number, patch: Partial<Item>) => setItems(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const num = (v: string) => (v === "" ? null : Number(v));

  async function save() {
    setSaving(true);
    // room_name: ส่งต่อให้ API บันทึกลง quotation_item.room_name (เปลี่ยนสินค้าแล้วห้องยังเดิม)
    // product_id: ส่งไปให้ server หาราคาเอง (ไม่ส่งราคาจากหน้าเว็บ)
    const sizes = items.map(({ item_id, product_id, width, height, quantity, room_name }) => ({
      width, height, quantity, item_id, product_id, room_name,
    }));
    const res = mode.kind === "create"
      ? await fetch("/api/admin/quotations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            estimate_id: mode.estimateId,
            items: sizes,
            project_name: projectName || undefined,
            set_count: setCount,
            discount_amount: discount, // ส่งแค่ส่วนลด server คิดยอดเอง
          }),
        })
      : await fetch(`/api/admin/quotations/${mode.quotationId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: sizes.map(({ item_id, ...s }) => ({ ...s, quotation_item_id: item_id })),
            project_name: projectName,
            set_count: setCount,
            discount_amount: discount, // ส่งแค่ส่วนลด server คิดยอดเอง
            customer: buyer === null ? undefined : cleanEstimateBuyer(buyer), // ล้างช่องที่ไม่ใช้กับประเภทนั้นก่อนส่ง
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
      product_id: product.product_id,
      name: product.name,
      price_unit: product.price_unit,
      unit_price: product.unit_price,
    });
    setPickingIndex(null); // ปิด ProductPicker
  }

  // เพิ่มการ์ดใหม่ต่อท้ายรายการ: ขนาดว่างไว้ให้แอดมินกรอก (ช่องจะขึ้นแดงจนกว่าจะกรอก) จำนวนเริ่มที่ 1
  //   TODO ตอนทำ API: item_id ติดลบ = สร้างแถวใหม่ใน quotation_item และต้องส่ง product_id ไปด้วย (ตอนนี้ Item ยังไม่มี)
  function handleAdd(product: Product) {
    // เลข id ชั่วคราว: น้อยกว่าตัวที่น้อยที่สุดอีก 1 ไม่ซ้ำการ์ดไหน เช่น [12, 13] → -1 / [12, -1] → -2
    const smallestId = Math.min(0, ...items.map((item) => item.item_id));
    const newItem: Item = {
      item_id: smallestId - 1,
      product_id: product.product_id,
      name: product.name,
      price_unit: product.price_unit,
      unit_price: product.unit_price,
      width: null,
      height: null,
      quantity: 1,
      room_name: null, // ไม่ระบุห้อง (ห้องมาจาก LIFF ของลูกค้า แอดมินไม่ได้เลือก)
      added: true,
    };
    setItems([...items, newItem]);
    setAdding(false); // ปิด ProductPicker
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
      product_id: original.product_id,
      name: original.name,
      price_unit: original.price_unit,
      unit_price: original.unit_price,
    });
  }

  const input = "w-full h-12 border border-border rounded-xl px-3 text-lg tabular-nums bg-white transition focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10";
  const error = "!border-red-500 bg-red-50";

  return (
    <>
      {/* ข้อมูลลูกค้าบนเอกสาร (หน้าแก้ไขเท่านั้น) แก้แค่สำเนาในใบนี้ ไม่กระทบโปรไฟล์ลูกค้า */}
      {buyer !== null && (
        <Card title="ข้อมูลลูกค้าบนเอกสาร" size="lg">
          <div className="px-3 pb-3 sm:px-5 sm:pb-5">
            <BuyerFields value={buyer} onChange={setBuyer} errors={buyerErrors} />
          </div>
        </Card>
      )}

      <Card title={setCount > 1 ? `รายการสินค้าต่อ 1 ชุด · ติดเหมือนกัน ${setCount} ชุด` : "รายการสินค้า"} size="lg">
        <div className="px-3 pb-3 sm:px-5 sm:pb-5 space-y-3">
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
            // สินค้าเดิมของการ์ดนี้ตอนเปิดหน้า · product_id ไม่ตรงกัน = ถูกเปลี่ยนสินค้าไปแล้ว
            const original = initialItems.find((item) => item.item_id === it.item_id);
            const changed = original !== undefined && original.product_id !== it.product_id;
            const isNew = it.added === true; // เพิ่มในหน้านี้ ไม่ได้มาจากใบประเมิน (เช็ก item_id ติดลบไม่ได้ รางมาตรฐานก็ติดลบ)
            return (
              <Fragment key={it.item_id}>
              {hasRooms && newRoom && (
                <p className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-base font-bold ${it.room_name ? "bg-primary/10 text-foreground" : "bg-muted text-muted-foreground"}`}>
                  <MapPin size={16} />{it.room_name ?? "ไม่ระบุห้อง"}
                </p>
              )}
              <div className={`rounded-2xl border p-3 sm:p-5 ${cardBorder(it, sizeError)}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <div>
                    <p className="text-lg font-semibold">
                      <span className="text-muted-foreground mr-2">{idx + 1}.</span>{it.name}
                      {/* ป้าย "เพิ่มใหม่" ให้แอดมินเห็นว่ารายการนี้ไม่มีในใบประเมินของลูกค้า */}
                      {isNew && (
                        <span className="ml-2 rounded-full bg-green-50 px-2.5 py-0.5 align-middle text-xs font-bold text-green-700">เพิ่มใหม่</span>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">ราคา {baht(it.unit_price)} / {it.price_unit}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={saving}
                      className="flex items-center gap-1.5 border border-soft-line bg-card text-foreground py-2 px-4 rounded-xl font-semibold cursor-pointer transition-colors hover:border-primary hover:text-primary disabled:opacity-50 disabled:cursor-not-allowed"
                      onClick={() => setPickingIndex(idx)}><ArrowRightLeft size={16} />เปลี่ยนสินค้า</button>
                    {/* เหลือการ์ดเดียว = ลบไม่ได้ (ใบเสนอราคาต้องมีอย่างน้อย 1 รายการ) */}
                    <button type="button" disabled={saving || items.length === 1}
                      title={items.length === 1 ? "ต้องมีอย่างน้อย 1 รายการ" : undefined}
                      className="flex items-center gap-1.5 border border-red-100 bg-card text-red-600 py-2 px-4 rounded-xl font-semibold cursor-pointer transition-colors hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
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
                {/* ช่องกรอก: มือถือ 1 / iPad แนวตั้ง 2 / iPad แนวนอนขึ้นไป 3 */}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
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

                {/* บรรทัดราคา: วิธีคิดเป็นประโยค + ราคารวมของรายการ */}
                <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 bg-admin-background rounded-xl px-3 py-2 sm:px-4 sm:py-3">
                  <p className="text-base text-muted-foreground">
                    {priceSentence(it)}
                  </p>
                  <p className="text-xl font-bold tabular-nums">{baht(lineTotal(it, it.price_unit))}</p>
                </div>
                {sizeError && <p className="text-base text-red-600 mt-2">กรุณากรอกกว้างและสูงให้ครบ</p>}
                {badQty(it) && <p className="text-base text-red-600 mt-2">จำนวนต้องเป็นเลขเต็มตั้งแต่ 1 ขึ้นไป</p>}
              </div>
              </Fragment>
            );
          })}
          {/* ปุ่มเพิ่มสินค้า: กรอบเส้นประใต้การ์ดสุดท้าย (design-mockups/quotation-new-v2 ข้อ 6)
                TODO: ยังไม่สวย ปรับตอนทำ redesign หน้าแอดมิน */}
          <button type="button" disabled={saving}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/25 text-lg font-semibold text-primary cursor-pointer transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={() => setAdding(true)}>
            <Plus size={20} />เพิ่มสินค้า
          </button>
          {adding && (
            <ProductPicker
              products={products}
              rowNumber={items.length + 1}
              currentName={null}
              onPick={handleAdd}
              onClose={() => setAdding(false)}
            />
          )}
          <p className="text-base text-muted-foreground">
            ราคาต่อหน่วยมาจากข้อมูลสินค้า 
          </p>
        </div>
      </Card>

      {/* ข้อมูลเอกสาร + สรุปยอดเงิน: iPad แนวตั้ง ซ้อนกัน · iPad แนวนอน / จอคอม วางคู่กัน */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="ข้อมูลเอกสาร" size="lg">
          <div className="px-3 pb-3 sm:px-5 sm:pb-5 space-y-4 text-base">
            {!editing && <div>
              <span className="font-medium">ผู้จัดทำ</span>
              <p className="text-lg">{adminName ?? "-"}</p>
            </div>}
            {/* จำนวนชุด: ลูกค้าขอเปลี่ยน เช่น 3 ชุดแทน 2 ชุด (notes-admin-quotation ข้อ 1) */}
            <label className="block">
              <span className="font-medium">จำนวนชุด (ติดเหมือนกันกี่ชุด)</span>
              <input type="number" inputMode="numeric" min="1" max={MAX_ROOMS} step="1"
                className={`${input} ${badSetCount ? error : ""}`}
                value={setCount} onChange={(e) => setSetCount(Number(e.target.value))} />
              {badSetCount && <p className="text-base text-red-600 mt-2">จำนวนชุดต้องเป็นเลขเต็ม 1–{MAX_ROOMS}</p>}
            </label>
            <label className="block">
              <span className="font-medium">ชื่อโปรเจค / สถานที่ติดตั้ง (ไม่บังคับ)</span>
              <input className={`${input} font-sans`} value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="เช่น บ้านคุณสมชาย ห้องนอน" />
            </label>
          </div>
        </Card>

        <Card title="สรุปยอดเงิน" size="lg">
          <div className="px-3 pb-3 sm:px-5 sm:pb-5 space-y-2 text-base">
            {setCount > 1 && <Row label="รวมต่อ 1 ชุด" value={baht(roomSubTotal)} />}
            {setCount > 1 && <Row label="ติดเหมือนกัน" value={`× ${setCount} ชุด`} />}
            {/* ราคาเต็ม → ส่วนลด → VAT / ยอดรวมด้านล่างเป็นยอดหลังลด (แอดมินเห็นยอดเปลี่ยนทันทีตอนพิมพ์) */}
            <Row label="ราคาเต็ม" value={baht(fullTotal)} />
            {/* ส่วนลดทั้งใบ (บาท): ลูกค้าขอลด → แก้ที่นี่ที่เดียว ห้ามแก้ใน FlowAccount (docs/notes-payment.md) */}
            <label className="flex items-center justify-between gap-3">
              <span>ส่วนลด (บาท)</span>
              <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00"
                className={`h-10 w-40 border border-border rounded-lg px-3 text-right tabular-nums bg-white transition focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 ${badDiscount ? error : ""}`}
                value={discount} onChange={(e) => setDiscount(e.target.value === "" ? 0 : Number(e.target.value))} />
            </label>
            {badDiscount && <p className="text-base text-red-600">ส่วนลดต้องตั้งแต่ 0 และน้อยกว่าราคาเต็ม {baht(fullTotal)}</p>}
            <Row label="มูลค่าสินค้า (ก่อน VAT 7%)" value={baht(beforeVat)} />
            <Row label="ภาษีมูลค่าเพิ่ม (VAT 7%)" value={baht(vat)} />
            <div className="flex flex-wrap justify-between items-baseline gap-x-3 border-t border-soft-line pt-3 mt-1">
              <span className="text-lg font-semibold">รวมทั้งสิ้น (รวม VAT)</span>
              <span className="text-3xl font-bold tabular-nums text-primary">{baht(total)}</span>
            </div>
            <Row label="มัดจำ 50% (ชำระก่อน)" value={baht(depositAmount)} />
            <Row label="คงเหลือ (ชำระหลังติดตั้ง)" value={baht(total - depositAmount)} />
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
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
