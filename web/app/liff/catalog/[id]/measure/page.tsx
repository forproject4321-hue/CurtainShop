"use client"
import { use, useState } from "react";
import { useLiffData } from "@/components/liff/LiffProvider";
import { useCart } from "@/components/liff/CartProvider";
import { PageHeader } from "@/components/liff/PageHeader";
import { Plus, Trash2 } from "lucide-react";
import { isAreaUnit, lineTotal, lineArea, missingSize, priceMode } from "@/lib/pricing";
import { MAX_QTY } from "@/lib/quantity";
import { RoomBar } from "@/components/liff/RoomPicker";

type Product = {
  product_id: number;
  name: string;
  base_price: number;
  price_unit: string;
};

// ============================================================
// บล็อก 1: ข้อมูลของ 1 กล่อง (1 กล่อง = หน้าต่าง 1 ขนาด)
// ============================================================
// ค่าที่ลูกค้ากรอกเก็บเป็นข้อความ (string) ไม่ใช่ตัวเลข
//   เพราะระหว่างพิมพ์ ช่องอาจยังว่าง "" หรือพิมพ์ค้างไว้ที่ "1." ซึ่งเก็บเป็นตัวเลขไม่ได้
type Win = {
  id: number;  // เลขประจำกล่อง ใช้ตอนแก้ค่าหรือลบกล่อง
  w: string;   // กว้าง (เมตร)
  h: string;   // สูง (เมตร)
  qty: string; // จำนวนบาน
};

// สร้างกล่องใหม่: กว้าง/สูงยังว่าง จำนวนเริ่มที่ 1
function newWin(id: number): Win {
  return { id: id, w: "", h: "", qty: "1" };
}

// ============================================================
// บล็อก 2: ฟังก์ชันช่วย (หน้าบ้าน)
// ============================================================

// แปลงข้อความเป็นตัวเลข
//   "2.5" → 2.5
//   ""    → NaN (แปลว่า "ยังไม่ได้กรอก")
//   ที่ไม่ใช้ Number("") ตรงๆ เพราะมันได้ 0 → ระบบจะเข้าใจผิดว่าลูกค้ากรอก 0
function num(text: string): number {
  if (text.trim() === "") {
    return NaN;
  }
  return Number(text);
}

// แสดงเป็นเงินบาท ใส่ลูกน้ำ ทศนิยมไม่เกิน 2 ตำแหน่ง
//   1500     → "฿1,500"
//   1234.567 → "฿1,234.57"
function baht(amount: number): string {
  const formatted = amount.toLocaleString("th-TH", { maximumFractionDigits: 2 });
  return "฿" + formatted;
}

// ตรวจตัวอักษรที่ลูกค้าพิมพ์ในช่องกว้าง/สูง (ผ่าน = true)
//   รับ: เลขไม่เกิน 3 หลัก + ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น "" "2" "2." "2.5" "150.25"
//   ไม่รับ: "2.555" (ทศนิยม 3 ตำแหน่ง) "1000" (4 หลัก) "abc" (ไม่ใช่ตัวเลข)
//   อ่าน pattern:  ^ = เริ่มต้น  \d{0,3} = ตัวเลข 0-3 ตัว
//                 (\.\d{0,2})? = จุด + ตัวเลข 0-2 ตัว (มีหรือไม่มีก็ได้)  $ = จบ
const DECIMAL_PATTERN = /^\d{0,3}(\.\d{0,2})?$/;
function okDecimal(text: string): boolean {
  return DECIMAL_PATTERN.test(text);
}

// ตรวจตัวอักษรที่ลูกค้าพิมพ์ในช่องจำนวน (ผ่าน = true)
//   รับ: เลขจำนวนเต็มไม่เกิน 3 หลัก เช่น "" "1" "12"
//   ไม่รับ: "1.5" (มีจุด) "1000" (4 หลัก)
const INTEGER_PATTERN = /^\d{0,3}$/;
function okInt(text: string): boolean {
  return INTEGER_PATTERN.test(text);
}

// แปลงกล่องเป็นรูปแบบที่สูตรราคา (lib/pricing.ts) ต้องการ
//   ต้องแปลงก่อน เพราะกล่องเก็บค่าเป็นข้อความ แต่สูตรต้องใช้ตัวเลข
//   เช่น { w: "2", h: "1.5", qty: "1" } ราคา 500 → { width: 2, height: 1.5, quantity: 1, unit_price: 500 }
function toLine(win: Win, price: number) {
  return {
    width: num(win.w),
    height: num(win.h),
    quantity: num(win.qty),
    unit_price: price,
  };
}

// ตรวจค่าในกล่อง
//   กรอกครบ   → null
//   ไม่ครบ/ผิด → ข้อความ error ที่จะโชว์ให้ลูกค้าเห็น
function winError(win: Win, unit: string): string | null {
  // 1) จำนวนต้องเป็นเลขจำนวนเต็ม 1 ถึง MAX_QTY
  const qty = num(win.qty);
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= MAX_QTY;
  if (!qtyOk) {
    return `จำนวนต้องเป็นเลข 1–${MAX_QTY}`;
  }

  // 2) ขนาดต้องครบตามหน่วย (ใช้ missingSize จาก lib ให้ตรงกับที่ server ตรวจ)
  //    ส่งราคา 0 ไป เพราะตอนนี้ตรวจแค่ขนาด ยังไม่ได้คิดเงิน
  if (missingSize(toLine(win, 0), unit)) {
    if (isAreaUnit(unit)) {
      return "กรุณากรอกกว้างและสูงให้มากกว่า 0";
    }
    return "กรุณากรอกความกว้างให้มากกว่า 0";
  }

  return null;
}

// ราคาของกล่อง (บาท)
//   กรอกยังไม่ครบ → 0 (ยังไม่โชว์ราคา เพราะคิดจากค่าที่ไม่ครบจะได้ตัวเลขผิด)
//   เช่น กว้าง 2 สูง 1.5 จำนวน 1 ราคา ฿500/ตร.ม. → 3 ตร.ม. × ฿500 = 1500
function winTotal(win: Win, product: Product): number {
  if (winError(win, product.price_unit)) {
    return 0;
  }
  const line = toLine(win, product.base_price);
  return lineTotal(line, product.price_unit);
}

// พื้นที่รวม / ความยาวรวม / หลาที่ใช้ ของกล่อง (ไว้แสดงผล)
//   กรอกยังไม่ครบ → 0
//   สินค้าชิ้น/ชุด → lineArea ให้ null กลับมา → แสดงเป็น 0
function winSize(win: Win, product: Product): number {
  if (winError(win, product.price_unit)) {
    return 0;
  }
  const line = toLine(win, product.base_price);
  const size = lineArea(line, product.price_unit);
  if (size === null) {
    return 0;
  }
  return size;
}

export default function MeasurePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLiffData<{ product: Product }>(`/api/liff/catalog/${id}`);
  const { add } = useCart();

  // ============================================================
  // บล็อก 3: state ของหน้า (ต้องอยู่ก่อน return เพราะเป็น hook)
  // ============================================================
  const [wins, setWins] = useState<Win[]>([newWin(1)]);
  const [tried, setTried] = useState(false); // กดเพิ่มแล้วอย่างน้อย 1 ครั้ง → โชว์ error ทุกกล่อง
  const [added, setAdded] = useState(false);

  if (error) return <p className="py-16 text-center text-stone-500">{error}</p>;
  if (!data) return <p className="py-16 text-center text-stone-400">กำลังโหลด...</p>;

  const p = data.product;

  // ============================================================
  // บล็อก 4: หน่วยนี้ใช้ช่องไหนบ้าง
  //   ตร.ม. / หลา = กว้าง + สูง + จำนวนบาน
  //   เมตร        = กว้าง + จำนวนบาน (ซ่อนสูง)
  //   ชิ้น / ชุด   = จำนวนอย่างเดียว
  // ============================================================
  const mode = priceMode(p.price_unit);
  const showWidth = mode !== "piece";          // ชิ้น/ชุด ไม่ต้องกรอกกว้าง
  const showHeight = isAreaUnit(p.price_unit); // เฉพาะ ตร.ม. / หลา ที่ต้องกรอกสูง

  // ชื่อบรรทัดสรุปขนาดในกล่อง
  let sizeLabel = "ความยาวรวม"; // เมตร
  if (mode === "yard") {
    sizeLabel = "ผ้าที่ใช้";
  } else if (showHeight) {
    sizeLabel = "พื้นที่รวม"; // ตร.ม.
  }

  // ชื่อช่องจำนวน: ชิ้น/ชุด ใช้หน่วยของสินค้า เช่น "จำนวน (ชุด)" / ผ้าม่านนับเป็นบาน
  let qtyLabel = "จำนวน (บาน)";
  if (mode === "piece") {
    qtyLabel = `จำนวน (${p.price_unit})`;
  }

  // ============================================================
  // บล็อก 5: การกระทำของผู้ใช้
  // ============================================================

  // ลูกค้าพิมพ์ในช่อง กว้าง / สูง / จำนวน ของกล่องที่ id = winId
  function update(winId: number, field: "w" | "h" | "qty", value: string) {
    // พิมพ์ตัวที่ไม่ผ่าน (เช่น ตัวอักษร, ทศนิยม 3 ตำแหน่ง) = ไม่รับ ช่องจะไม่เปลี่ยน
    let ok: boolean;
    if (field === "qty") {
      ok = okInt(value);
    } else {
      ok = okDecimal(value);
    }
    if (!ok) {
      return;
    }

    setAdded(false); // แก้ค่าแล้ว ซ่อนข้อความ "เพิ่มแล้ว" ของรอบก่อน

    // สร้างรายการกล่องใหม่ เปลี่ยนแค่กล่องที่แก้ กล่องอื่นเหมือนเดิม
    //   (React ต้องได้ array ใหม่ถึงจะรู้ว่าต้องวาดหน้าใหม่ แก้ของเดิมตรงๆ ไม่ได้)
    const newWins = wins.map((win) => {
      if (win.id !== winId) {
        return win;
      }
      return { ...win, [field]: value };
    });
    setWins(newWins);
  }

  // เพิ่มกล่องใหม่ต่อท้าย id = id มากสุดตอนนี้ + 1 (ไม่ซ้ำกับกล่องที่มีอยู่)
  function addWin() {
    let maxId = 0;
    for (const win of wins) {
      if (win.id > maxId) {
        maxId = win.id;
      }
    }
    setWins([...wins, newWin(maxId + 1)]);
  }

  // ลบกล่อง = เก็บไว้ทุกกล่อง ยกเว้นกล่องที่ id = winId
  function removeWin(winId: number) {
    const newWins = wins.filter((win) => win.id !== winId);
    setWins(newWins);
  }

  // ราคารวมทุกกล่อง (กล่องที่กรอกไม่ครบ winTotal ให้ 0)
  //   เช่น กล่อง 1 = 1500, กล่อง 2 = 0 (ยังกรอกไม่ครบ) → 1500
  const grandTotal = wins.reduce((sum, win) => sum + winTotal(win, p), 0);

  // กด "เพิ่มลงใบสรุปราคา"
  function submit() {
    setTried(true); // ให้โชว์ error ทุกกล่อง แม้กล่องที่ยังไม่ได้พิมพ์อะไร

    // กล่องที่ยังกรอกไม่ครบ มีสักกล่อง = ยังไม่เพิ่ม
    const badWins = wins.filter((win) => winError(win, p.price_unit) !== null);
    if (badWins.length > 0) {
      return;
    }

    // 1 กล่อง = 1 รายการในตะกร้า (เก็บแค่ขนาด/จำนวน ไม่เก็บราคา ราคาดึงใหม่ตอนเปิดใบสรุป)
    for (const win of wins) {
      let width: number | undefined = undefined;
      if (showWidth) {
        width = Number(win.w);
      }
      let height: number | undefined = undefined;
      if (showHeight) {
        height = Number(win.h);
      }
      add({
        product_id: p.product_id,
        quantity: Number(win.qty),
        width: width,
        height: height,
      });
    }

    // เริ่มฟอร์มใหม่ให้กรอกชุดถัดไปได้เลย
    setWins([newWin(1)]);
    setTried(false);
    setAdded(true);
  }

  const inputCls = "w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary";

  return (
    <div className="-mx-4 -mt-4 pb-4">
      <PageHeader backHref={`/liff/catalog/${p.product_id}`} backLabel={mode === "piece" ? "ระบุจำนวน" : "กรอกขนาดหน้าต่าง"} />

      {/* สินค้าที่เลือก */}
      <section className="space-y-1 px-4 pt-2">
        <h1 className="text-lg font-semibold leading-snug">{p.name}</h1>
        <p className="text-xl font-semibold tabular-nums text-primary">
          {baht(p.base_price)}
          <span className="text-sm font-normal text-stone-500"> / {p.price_unit}</span>
        </p>
      </section>

      {/* ฟอร์ม: 1 กล่อง = 1 ขนาดหน้าต่าง (หน้าต่างขนาดเดียวกันหลายบาน ใส่ในช่องจำนวน) */}
      <section className="space-y-3 px-4 pt-5">
        <h2 className="font-medium">{mode === "piece" ? "จำนวน" : "ขนาดหน้าต่าง"}</h2>

        {wins.map((x, i) => {
          const err = winError(x, p.price_unit);
          const showErr = err && (tried || x.w !== "" || x.h !== "");
          return (
            <div key={x.id} className="space-y-4 rounded-2xl border border-border bg-card p-4">
              {mode !== "piece" && (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">หน้าต่างที่ {i + 1}</span>
                  {/* ปุ่มลบ: ซ่อนไว้ถ้าเหลือกล่องเดียว */}
                  {wins.length > 1 && (
                    <button type="button" aria-label="ลบหน้าต่างนี้" onClick={() => removeWin(x.id)}
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-muted active:text-red-600">
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
              )}

              {/* กว้าง / สูง: มีสูง = 2 คอลัมน์, ไม่มีสูง = กว้างเต็มแถว */}
              {showWidth && (
                <div className={`grid gap-3 ${showHeight ? "grid-cols-2" : "grid-cols-1"}`}>
                  <label className="block">
                    <span className="mb-1 block text-sm text-stone-500">กว้าง (ม.)</span>
                    <input type="text" inputMode="decimal" placeholder="0.00" value={x.w}
                      onChange={(e) => update(x.id, "w", e.target.value)} className={inputCls} />
                  </label>
                  {showHeight && (
                    <label className="block">
                      <span className="mb-1 block text-sm text-stone-500">สูง (ม.)</span>
                      <input type="text" inputMode="decimal" placeholder="0.00" value={x.h}
                        onChange={(e) => update(x.id, "h", e.target.value)} className={inputCls} />
                    </label>
                  )}
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-sm text-stone-500">{qtyLabel}</span>
                <input type="text" inputMode="numeric" placeholder="1" value={x.qty}
                  onChange={(e) => update(x.id, "qty", e.target.value)} className={inputCls} />
              </label>

              {/* สรุปของกล่องนี้ */}
              <div className="space-y-1 border-t border-stone-100 pt-3 text-sm">
                {showWidth && (
                  <div className="flex justify-between">
                    <span className="text-stone-500">{sizeLabel}</span>
                    <span className="font-semibold tabular-nums">{winSize(x, p).toFixed(2)} {p.price_unit}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-500">{mode === "piece" ? "ราคา" : "ราคาหน้าต่างนี้"}</span>
                  <span className="font-semibold tabular-nums text-primary">{baht(winTotal(x, p))}</span>
                </div>
                {/* สูตรที่ใช้คิดราคา ให้ลูกค้าเห็นว่าได้ตัวเลขมายังไง */}
                <p className="text-right text-xs tabular-nums text-stone-400">
                  {mode === "piece" ? (num(x.qty) || 0) : winSize(x, p).toFixed(2)} {p.price_unit} × {baht(p.base_price)}/{p.price_unit}
                </p>
              </div>

              {showErr && <p className="text-sm text-red-600" role="alert">{err}</p>}
            </div>
          );
        })}

        {/* ปุ่มเพิ่มกล่องหน้าต่างใหม่ (สินค้านับชิ้นไม่ต้องมี) */}
        {mode !== "piece" && (
          <button type="button" onClick={addWin}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-stone-300 py-3 text-sm font-medium text-stone-600 active:bg-stone-100">
            <Plus size={16} /> เพิ่มหน้าต่าง
          </button>
        )}
      </section>

      {/* ราคาประเมินรวม (สินค้านี้ตัวเดียว / รวมทุกสินค้าอยู่หน้าสรุปราคา) */}
      <section className="px-4 pt-5">
        <div className="flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3">
          <span className="text-sm text-stone-600">ราคาประเมินรวม</span>
          <span className="text-xl font-semibold tabular-nums text-primary">{baht(grandTotal)}</span>
        </div>
        <p className="pt-1.5 text-xs text-stone-400">ราคาเบื้องต้น ช่างจะวัดจริงอีกครั้งก่อนออกใบเสนอราคา</p>
      </section>

      {/* ปุ่ม */}
      <div className="space-y-2 px-4 pt-6">
        {/* ห้องที่ติดตั้ง (ไม่บังคับ) ทุกหน้าต่างในหน้านี้จะลงห้องเดียวกัน */}
        <RoomBar />
        <button type="button" onClick={submit}
          className="w-full rounded-xl bg-stone-900 py-2.5 text-sm font-semibold text-white active:bg-stone-700 disabled:bg-stone-300">
          เพิ่มลงใบสรุปราคา
        </button>
        {added && <p className="text-center text-sm text-green-700" role="status">เพิ่มลงใบสรุปราคาแล้ว</p>}
      </div>
    </div>
  );
}
