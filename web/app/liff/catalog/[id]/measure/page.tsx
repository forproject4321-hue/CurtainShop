"use client"
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiffData } from "@/components/liff/LiffProvider";
import { useCart } from "@/components/liff/CartProvider";
import { PageHeader } from "@/components/liff/PageHeader";
import { Plus, Trash2 } from "lucide-react";
import { isAreaUnit, isRailProduct, lineTotal, lineArea, missingSize, priceMode, STANDARD_RAIL_PRODUCT_ID } from "@/lib/pricing";
import { MAX_QTY } from "@/lib/quantity";
import { RoomBar } from "@/components/liff/RoomPicker";
import { railPickHref, saveDraft, takeDraft } from "@/components/liff/rail-pick";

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
  railId: number; // รางที่เลือก (ผ้าม่านเท่านั้น) = product_id ของราง · เริ่มที่รางมาตรฐาน (STANDARD_RAIL_PRODUCT_ID)
  railQty: string; // จำนวนราง (เฉพาะรางที่ขายเป็นชุด ลูกค้ากรอกเอง ดูความยาวต่อชุดในหน้ารายละเอียดราง)
  noRail: boolean; // true = ลูกค้าไม่เอาราง
};

function newWin(id: number): Win {
  return { id: id, w: "", h: "", qty: "1", railId: STANDARD_RAIL_PRODUCT_ID, railQty: "1", noRail: false };
}
// กลับมาจากหน้าเลือกราง → กล่องที่จำไว้ + ใส่รางที่เลือกให้กล่องนั้น / ไม่มีอะไรต้องทำ = null
//   ?win=2&rail=95 → กล่องที่ 2 ได้ราง 95 · ?win=2 (กดย้อนกลับ ไม่ได้เลือก) → รางเดิม
//   ไม่มี ?win= หรือใช้ค่าที่จำไว้ไปแล้ว → null (ใช้กล่องที่มีอยู่ต่อ)
function returnedWins(productId: string, winParam?: string, railParam?: string): Win[] | null {
  if (!winParam) {
    return null;
  }
  const draft = takeDraft<Win>(productId);
  if (!draft) {
    return null;
  }
  const railId = Number(railParam);
  if (!railParam || !Number.isSafeInteger(railId) || railId < 1) {
    return draft;
  }
  return draft.map((win) => {
    if (win.id !== Number(winParam)) {
      return win;
    }
    // จำนวนรางเริ่มที่จำนวนบาน (1 บาน = 1 ชุด) ลูกค้าแก้เองได้
    return { ...win, railId: railId, railQty: win.qty, noRail: false };
  });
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

// รางมาตรฐาน (STANDARD_RAIL_PRODUCT_ID ใน lib/pricing.ts) จากรายการราง
//   หาไม่เจอไม่เกิดจริง: หน้าเช็กไว้ก่อนแสดงกล่อง (บล็อก 4)
function standardRailOf(rails: Product[]): Product {
  for (const rail of rails) {
    if (rail.product_id === STANDARD_RAIL_PRODUCT_ID) {
      return rail;
    }
  }
  throw new Error("ไม่พบรางมาตรฐาน");
}

// รางที่กล่องนี้เลือก
//   railId 94 → รางมาตรฐาน · railId 95 → รางพิเศษ product_id 95
//   หาไม่เจอ (ร้านเพิ่งปิดสินค้า) → รางมาตรฐาน
function winRail(win: Win, rails: Product[]): Product {
  for (const rail of rails) {
    if (rail.product_id === win.railId) {
      return rail;
    }
  }
  return standardRailOf(rails);
}

// รางที่ขายเป็นชุด/ชิ้น (ไม่ได้คิดตามความยาว) → ลูกค้ากรอกจำนวนชุดเอง
//   "ชุด" → true · "เมตร" → false (รางมาตรฐาน = เมตร)
function isSetRail(rail: Product): boolean {
  return priceMode(rail.price_unit) === "piece";
}

// ตรวจจำนวนราง (เฉพาะรางชุด) ผ่าน = null
//   "2" → null · "" / "0" / "1.5" → "จำนวนรางต้องเป็นเลข 1–99"
function railQtyError(win: Win, rails: Product[]): string | null {
  if (!isSetRail(winRail(win, rails))) {
    return null;
  }
  const qty = num(win.railQty);
  if (Number.isInteger(qty) && qty >= 1 && qty <= MAX_QTY) {
    return null;
  }
  return `จำนวนรางต้องเป็นเลข 1–${MAX_QTY}`;
}

// ราคารางของกล่อง (บาท)
//   สินค้าที่ไม่ใช่ผ้าม่าน หรือกรอกยังไม่ครบ → 0
//   ไม่เอาราง → 0
//   รางเมตร (รวมรางมาตรฐาน) = กว้าง × จำนวนบาน × ราคา   กว้าง 2 ม. × 1 บาน × ฿950 → 1900
//   รางชุด = จำนวนชุดที่ลูกค้ากรอก × ราคา              2 ชุด × ฿1,800 → 3600
function railTotal(win: Win, product: Product, rails: Product[]): number {
  if (win.noRail) {
    return 0;
  }
  if (!isAreaUnit(product.price_unit) || winError(win, product.price_unit) || railQtyError(win, rails)) {
    return 0;
  }
  const rail = winRail(win, rails);
  const line = toLine(win, rail.base_price);
  if (isSetRail(rail)) {
    line.quantity = num(win.railQty);
  }
  return lineTotal(line, rail.price_unit);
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

export default function MeasurePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ win?: string; rail?: string }>; // มีเฉพาะตอนกลับมาจากหน้าเลือกราง
}) {
  const { id } = use(params);
  const { win: winParam, rail: railParam } = use(searchParams);
  const router = useRouter();
  const { data, error } = useLiffData<{ product: Product }>(`/api/liff/catalog/${id}`);
  // แคตตาล็อกทั้งหมด ไว้หารางพิเศษ (สินค้าที่ติด tag "ราง")
  const catalog = useLiffData<{ products: (Product & { tags: unknown })[] }>("/api/liff/catalog");
  const { addMany } = useCart();

  // ============================================================
  // บล็อก 3: state ของหน้า (ต้องอยู่ก่อน return เพราะเป็น hook)
  // ============================================================
  const [wins, setWins] = useState<Win[]>([newWin(1)]);
  const [tried, setTried] = useState(false); // กดเพิ่มแล้วอย่างน้อย 1 ครั้ง → โชว์ error ทุกกล่อง
  const [added, setAdded] = useState(false);
  // ไม่ลบ ?win=&rail= ออกจาก URL: Next นับ query ต่าง = คนละหน้า ลบแล้วหน้าเริ่มใหม่ ค่าที่กรอก + รางที่เลือกหายหมด

  // กลับมาจากหน้าเลือกราง → เอากล่องที่จำไว้ + รางที่เลือก มาแสดง
  //   ต้องทำใน useEffect ไม่ใช่ใน useState(...) เพราะ Next เก็บหน้าเก่าไว้ (cacheComponents)
  //   กลับมาหน้าเดิม useState ไม่เริ่มใหม่ แต่ useEffect รันใหม่ทุกครั้งที่หน้ากลับมาแสดง
  useEffect(() => {
    const restored = returnedWins(id, winParam, railParam);
    if (restored) {
      // ESLint เตือนเรื่อง setState ใน effect แต่ตั้งใจ: sessionStorage อ่านได้เฉพาะในเบราว์เซอร์
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWins(restored);
    }
  }, [id, winParam, railParam]);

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
  const showRail = showHeight;                 // ผ้าม่าน (ตร.ม. / หลา) ทุกรายการมีราง

  // รางพิเศษทั้งหมด ไว้หาชื่อ/ราคาของรางที่กล่องเลือกไว้ (ไม่ได้โชว์เป็นรายการ ลูกค้าไปเลือกที่หน้าแคตตาล็อก)
  const allProducts = catalog.data?.products ?? [];
  const rails = allProducts.filter((product) => isRailProduct(product.tags));

  // ผ้าม่านต้องมีรางมาตรฐาน · รอแคตตาล็อกโหลด / หาไม่เจอ (แอดมินเผลอลบ/ซ่อน) → ไม่แสดงกล่อง
  const hasStandardRail = rails.some((rail) => rail.product_id === STANDARD_RAIL_PRODUCT_ID);
  if (showRail && !catalog.data) return <p className="py-16 text-center text-stone-400">กำลังโหลด...</p>;
  if (showRail && !hasStandardRail) return <p className="py-16 text-center text-stone-500">ไม่พบรางมาตรฐาน กรุณาติดต่อร้าน</p>;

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
  function update(winId: number, field: "w" | "h" | "qty" | "railQty", value: string) {
    // พิมพ์ตัวที่ไม่ผ่าน (เช่น ตัวอักษร, ทศนิยม 3 ตำแหน่ง) = ไม่รับ ช่องจะไม่เปลี่ยน
    let ok: boolean;
    if (field === "qty" || field === "railQty") {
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

  // ลูกค้ากด "รางมาตรฐาน" ของกล่องที่ id = winId
  function chooseStandardRail(winId: number) {
    setAdded(false);
    const newWins = wins.map((win) => {
      if (win.id !== winId) {
        return win;
      }
      return { ...win, railId: STANDARD_RAIL_PRODUCT_ID, noRail: false};
    });
    setWins(newWins);
  }

  // ลูกค้ากด "ไม่เอาราง" ของกล่องที่ id = winId        
  function chooseNoRail(winId: number) {
    setAdded(false);
    const newWins = wins.map((win) => {
      if (win.id !== winId) {
        return win;
      }
      return { ...win, railId: STANDARD_RAIL_PRODUCT_ID, noRail: true };
    });
    setWins(newWins);
  }        

  // ลูกค้ากด "รางพิเศษ" / "เปลี่ยน" → จำค่าที่กรอกไว้ แล้วไปเลือกรางที่หน้าแคตตาล็อก (เฉพาะราง)
  function pickSpecialRail(winId: number) {
    saveDraft(id, wins);
    router.push(railPickHref(id, winId));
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

  // ราคารวมทุกกล่อง = ผ้า + ราง (กล่องที่กรอกไม่ครบ ได้ 0)
  //   เช่น กล่อง 1 = 1500 + 500, กล่อง 2 = 0 (ยังกรอกไม่ครบ) → 2000
  const grandTotal = wins.reduce((sum, win) => sum + winTotal(win, p) + railTotal(win, p, rails), 0);

  // กด "เพิ่มลงใบสรุปราคา"
  function submit() {
    setTried(true); // ให้โชว์ error ทุกกล่อง แม้กล่องที่ยังไม่ได้พิมพ์อะไร

    // กล่องที่ยังกรอกไม่ครบ มีสักกล่อง = ยังไม่เพิ่ม
    const badWins = wins.filter((win) => winError(win, p.price_unit) !== null || (showRail && railQtyError(win, rails) !== null));
    if (badWins.length > 0) {
      return;
    }

    // 1 กล่อง = 1 รายการในตะกร้า (เก็บแค่ขนาด/จำนวน ไม่เก็บราคา ราคาดึงใหม่ตอนเปิดใบสรุป)
    const newItems = [];
    for (const win of wins) {
      let width: number | undefined = undefined;
      if (showWidth) {
        width = Number(win.w);
      }
      let height: number | undefined = undefined;
      if (showHeight) {
        height = Number(win.h);
      }
      // รางมาตรฐานไม่ต้องเก็บ (ไม่มี rail_id = รางมาตรฐาน)
      let railId: number | undefined = undefined;
      let railQty: number | undefined = undefined; // จำนวนราง เฉพาะรางชุด (รางเมตรคิดจากความกว้าง)
      if (showRail && win.railId !== STANDARD_RAIL_PRODUCT_ID) {
        railId = win.railId;
        if (isSetRail(winRail(win, rails))) {
          railQty = Number(win.railQty);
        }
      }
      newItems.push({
        product_id: p.product_id,
        quantity: Number(win.qty),
        width: width,
        height: height,
        rail_id: railId,
        rail_qty: railQty,
        no_rail: win.noRail,
      });
    }
    addMany(newItems);   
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

              {/* ราง: เริ่มที่รางมาตรฐาน · รางพิเศษ = ไปเลือกที่หน้าแคตตาล็อก (เฉพาะราง) แล้วกลับมา */}
              {showRail && (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-sm text-stone-500">ราง</legend>
                  <label className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${x.railId === STANDARD_RAIL_PRODUCT_ID && !x.noRail ? "border-primary bg-primary/5" : "border-stone-300"}`}>
                    <input type="radio" name={`rail-${x.id}`} checked={x.railId === STANDARD_RAIL_PRODUCT_ID && !x.noRail}
                      onChange={() => chooseStandardRail(x.id)} className="accent-[var(--primary)]" />
                    <span className="flex-1">รางมาตรฐาน ({standardRailOf(rails).name})</span>
                    <span className="tabular-nums text-stone-500">{baht(standardRailOf(rails).base_price)}/{standardRailOf(rails).price_unit}</span>
                  </label>
                  {x.railId === STANDARD_RAIL_PRODUCT_ID ? (
                    <button type="button" onClick={() => pickSpecialRail(x.id)}
                      className="flex w-full items-center gap-2 rounded-xl border border-stone-300 px-3 py-2.5 text-left text-sm">
                      <input type="radio" readOnly checked={false} tabIndex={-1} aria-hidden="true" className="accent-[var(--primary)]" />
                      <span className="flex-1">รางพิเศษ</span>
                      <span className="text-stone-500">เลือกจากแคตตาล็อก ›</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-primary bg-primary/5 px-3 py-2.5 text-sm">
                      <input type="radio" readOnly checked tabIndex={-1} aria-hidden="true" className="accent-[var(--primary)]" />
                      <span className="flex-1">
                        {winRail(x, rails).name}
                        <span className="block text-xs tabular-nums text-stone-500">{baht(winRail(x, rails).base_price)}/{winRail(x, rails).price_unit}</span>
                      </span>
                      <button type="button" onClick={() => pickSpecialRail(x.id)} className="font-semibold text-primary underline">เปลี่ยน</button>
                    </div>
                  )}
                  {/* รางชุด: ลูกค้ากรอกจำนวนชุดเอง (หน้าต่างกว้างกว่า 1 ชุด อาจต้องใช้หลายชุด) */}
                  {x.railId !== STANDARD_RAIL_PRODUCT_ID && isSetRail(winRail(x, rails)) && (
                    <label className="block">
                      <span className="mb-1 block text-sm text-stone-500">จำนวนราง ({winRail(x, rails).price_unit})</span>
                      <input type="text" inputMode="numeric" placeholder="1" value={x.railQty}
                        onChange={(e) => update(x.id, "railQty", e.target.value)} className={inputCls} />
                      {railQtyError(x, rails) && <span className="mt-1 block text-sm text-red-600">{railQtyError(x, rails)}</span>}
                    </label>
                  )}
                  {/* ไม่เอาราง: ลูกค้ามีรางอยู่แล้ว สั่งแค่ผ้าม่าน */}
                  <label className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${x.noRail ? "border-primary bg-primary/5" : "border-stone-300"}`}>
                    <input type="radio" name={`rail-${x.id}`} checked={x.noRail}
                      onChange={() => chooseNoRail(x.id)} className="accent-[var(--primary)]" />
                    <span className="flex-1">ไม่เอาราง</span>
                    <span className="text-stone-500">มีรางอยู่แล้ว</span>
                  </label>
                </fieldset>
              )}

              {/* สรุปของกล่องนี้ */}
              <div className="space-y-1 border-t border-stone-100 pt-3 text-sm">
                {showWidth && (
                  <div className="flex justify-between">
                    <span className="text-stone-500">{sizeLabel}</span>
                    <span className="font-semibold tabular-nums">{winSize(x, p).toFixed(2)} {p.price_unit}</span>
                  </div>
                )}
                {/* สูตรที่ใช้คิดราคา ให้ลูกค้าเห็นว่าได้ตัวเลขมายังไง */}
                <p className="text-right text-xs tabular-nums text-stone-400">
                  {mode === "piece" ? (num(x.qty) || 0) : winSize(x, p).toFixed(2)} {p.price_unit} × {baht(p.base_price)}/{p.price_unit}
                </p>
                {showRail && !x.noRail && (
                  <div className="flex justify-between">
                    <span className="text-stone-500">{winRail(x, rails).name}</span>
                    <span className="tabular-nums">{baht(railTotal(x, p, rails))}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-500">{mode === "piece" ? "ราคา" : "ราคาหน้าต่างนี้"}</span>
                  <span className="font-semibold tabular-nums text-primary">{baht(winTotal(x, p) + railTotal(x, p, rails))}</span>
                </div>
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
