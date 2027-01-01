"use client";
// ใบประเมินราคาฝั่งลูกค้า (Use Case 4-5) โครงเดียวกับใบเสนอราคา แต่เป็นเอกสารในระบบ ไม่ส่งเข้า FlowAccount
//   ขั้น 1 สรุปราคา: รายการจากตะกร้า ติ๊กเลือก -> "จัดทำใบประเมินราคา"
//   ขั้น 2 ใบประเมินราคา: ดูแบบเอกสาร -> "ส่งใบประเมินราคา" ให้แอดมิน / กด "แก้ไข" แก้ข้อมูลผู้ซื้อบนเอกสาร
//   ส่ง = POST /api/liff/estimates บันทึกลง price_estimate + price_estimate_item ข้อมูลลูกค้าที่แก้เก็บใน price_estimate.details.billing (ไม่แก้ข้อมูลของฉัน)
//   ส่งสำเร็จ = ลบรายการที่ส่งออกจากตะกร้า (รายการที่ไม่ได้ติ๊กยังอยู่) แล้วแสดงหน้าส่งสำเร็จ (SentScreen)
// ไม่มีปุ่มบันทึกรูป / Export PDF เพราะใบประเมินราคาไม่ใช่เอกสารทางการ (ส่งออกเอกสารเป็นงานแอดมิน UC16)
import { useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, ChevronLeft, PencilLine, Send, Trash2 } from "lucide-react";
import { baht, thDate } from "@/components/admin/ui";
import { useApi, useLiffData } from "@/components/liff/LiffProvider";
import { useCart, type CartItem } from "@/components/liff/CartProvider";
import { Panel } from "@/components/liff/ui";
import { BuyerGrid, cleanEstimateBuyer, EstimateBuyerForm, estimateBuyerErrors, estimateBuyerFrom, estimateBuyerProblem, type EstimateBuyer, type Me } from "@/components/liff/BuyerInfo";
import { isAreaUnit, lineArea, lineTotal, missingSize, sizeText, STANDARD_RAIL_PRODUCT_ID } from "@/lib/pricing";
import { r2, splitVat } from "@/lib/documents";
import { MAX_ROOMS } from "@/lib/room";

// ============================================================
// บล็อก 1: ชนิดข้อมูล
// ============================================================
// สินค้าจาก GET /api/liff/catalog (ใช้แค่ชื่อ ราคา หน่วย)
type Product = { product_id: number; name: string; base_price: number; price_unit: string };

// 1 บรรทัดในใบสรุปราคา = ของในตะกร้า + ชื่อ/ราคา/หน่วยจากแคตตาล็อก
//   id = key ของรายการในตะกร้า (ใช้ติ๊กเลือก และลบออกจากตะกร้าหลังส่ง)
//   room = ห้องที่ติดตั้ง (null = ไม่ระบุห้อง)
//   rail_id = รางพิเศษของผ้าม่านแถวนี้ (null = รางมาตรฐาน) ไว้ส่งให้ server
//   rail_qty = จำนวนรางที่ลูกค้ากรอก (เฉพาะรางชุด) ไว้ส่งให้ server / null = คิดตามความกว้าง
//   railOf = แถวนี้เป็นรางของผ้าม่านแถวไหน (id ของผ้าม่าน) / null = ไม่ใช่แถวราง
type Item = {
  id: string; product_id: number; name: string; price_unit: string; width: number | null; height: number | null; quantity: number; unit_price: number; room: string | null;
  rail_id: number | null;
  rail_qty: number | null;
  railOf: string | null;
  no_rail: boolean; // true = ลูกค้าไม่เอาราง ไว้ส่งให้ server
};

// ============================================================
// บล็อก 2: รวมตะกร้ากับแคตตาล็อก + คิดยอด
// ============================================================
// ตะกร้าเก็บแค่ product_id กับขนาด/จำนวน (ไม่เก็บราคา) → เติมชื่อ ราคา หน่วย จากแคตตาล็อกล่าสุด
// สินค้าที่ไม่มีในแคตตาล็อกแล้ว (ร้านปิดหรือลบ) ข้ามไป
// ผ้าม่านที่มีขนาดครบ = เพิ่มแถวรางต่อท้าย 1 แถว (ขนาด/จำนวน/ห้องเดียวกับผ้าม่าน)
//   ผ้าม่าน 2×1.5 ม. 1 บาน → [ผ้าม่าน, รางมาตรฐาน 2 ม. × 1 บาน]
//   รางพิเศษที่ร้านปิดไปแล้ว → ใช้รางมาตรฐานแทน
function joinCart(cart: CartItem[], products: Product[]): Item[] {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const standardRail = byId.get(STANDARD_RAIL_PRODUCT_ID); // รางมาตรฐาน (lib/pricing.ts)
  const items: Item[] = [];
  for (const c of cart) {
    const p = byId.get(c.product_id);
    if (!p) continue;
    const curtain: Item = {
      id: c.key, product_id: c.product_id, name: p.name, price_unit: p.price_unit,
      width: c.width ?? null, height: c.height ?? null, quantity: c.quantity, unit_price: p.base_price,
      room: c.room ?? null, rail_id: null, rail_qty: null, railOf: null, no_rail: c.no_rail ?? false,
    };
    items.push(curtain);
    if (curtain.no_rail) continue; // ไม่เอาราง → ไม่เพิ่มแถวราง
    if (!isAreaUnit(p.price_unit) || missingSize(curtain, p.price_unit)) continue;
    let rail = standardRail;
    const special = c.rail_id === undefined ? undefined : byId.get(c.rail_id);
    if (special) {
      rail = special;
      curtain.rail_id = special.product_id;
      curtain.rail_qty = c.rail_qty ?? null;
    }
    if (rail === undefined) continue; // หารางมาตรฐานไม่เจอ → server แจ้ง "ไม่พบรางมาตรฐาน" ตอนส่ง
    // จำนวนของแถวราง: รางชุดที่ลูกค้ากรอกจำนวนมา = ใช้จำนวนนั้น / อื่นๆ = จำนวนบานเดียวกับผ้าม่าน
    let railQuantity = c.quantity;
    if (curtain.rail_qty !== null) {
      railQuantity = curtain.rail_qty;
    }
    items.push({
      ...curtain, id: `${c.key}-rail`, product_id: rail.product_id, name: rail.name, price_unit: rail.price_unit,
      height: null, quantity: railQuantity, unit_price: rail.base_price, rail_id: null, rail_qty: null, railOf: c.key,
    });
  }
  return items;
}

// จัดกลุ่มรายการตามห้อง เรียงตามห้องที่ใส่ก่อน / "ไม่ระบุห้อง" ไว้ท้ายสุด
//   ใช้แค่ตอนแสดงผล ไม่มีผลกับราคา
function groupByRoom(list: Item[]): { room: string | null; items: Item[] }[] {
  const rooms = [...new Set(list.map((i) => i.room).filter((r): r is string => r !== null))];
  const groups = rooms.map((room) => ({ room: room as string | null, items: list.filter((i) => i.room === room) }));
  const noRoom = list.filter((i) => i.room === null);
  if (noRoom.length) groups.push({ room: null, items: noRoom });
  return groups;
}

// ยอดรวม: คิดเหมือน server (priceItems ใน lib/quotation.ts) ตัวเลขจะได้ตรงกัน
//   ทุกห้องใช้รายการเดียวกัน → ยอดต่อ 1 ห้อง × จำนวนห้อง (ราคาร้านรวม VAT แล้ว ไม่บวกเพิ่ม แค่แยกออกมาโชว์)
function sumUp(list: Item[], rooms: number) {
  const roomSubTotal = r2(list.reduce((s, i) => s + lineTotal(i, i.price_unit), 0));
  const total = r2(roomSubTotal * rooms);
  const { beforeVat, vat } = splitVat(total);
  return { rooms, roomSubTotal, beforeVat, vat, total };
}

export default function LiffEstimate() {
  // ============================================================
  // บล็อก 3: ข้อมูลและ state ของหน้า
  // ============================================================
  const api = useApi();
  const me = useLiffData<Me>("/api/liff/me");
  const catalog = useLiffData<{ products: Product[] }>("/api/liff/catalog");
  const cart = useCart();
  // เก็บรายการที่ "ไม่ติ๊ก" แทนที่ติ๊ก → ของที่เพิ่งใส่ตะกร้าถูกติ๊กไว้เองโดยไม่ต้องตั้งค่าใหม่
  const [unpicked, setUnpicked] = useState<Set<string>>(new Set());
  const [edited, setEdited] = useState<EstimateBuyer | null>(null);
  const [step, setStep] = useState<"summary" | "document">("summary");
  const [editing, setEditing] = useState(false);
  // กด "เสร็จ" ไปแล้วแต่ข้อมูลยังไม่ครบ = แสดงข้อความว่าขาดอะไร (ก่อนกดไม่ต้องเตือน ลูกค้ายังกรอกอยู่)
  const [triedDone, setTriedDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sentId, setSentId] = useState<number | null>(null); // ส่งแล้ว = estimate_id (มีค่า = แสดงหน้าส่งสำเร็จ)
  // จำนวนห้อง เก็บเป็นข้อความ เพราะระหว่างพิมพ์ช่องอาจว่าง
  const [roomText, setRoomText] = useState("1");

  // ข้อมูลผู้ซื้อ: ยังไม่แก้ = เติมจากโปรไฟล์ไว้ก่อน ลูกค้าแก้ / ลบเองได้ในโหมดแก้ไข
  const billing = edited ?? (me.data ? estimateBuyerFrom(me.data) : null);

  const loadError = me.error ?? catalog.error;
  if (loadError) return <Panel className="text-red-700 text-base">{loadError}</Panel>;
  if (!cart.loaded || !catalog.data || !billing) return <Panel className="text-center text-muted-foreground">กำลังโหลด...</Panel>;

  const items = joinCart(cart.items, catalog.data.products);
  const curtainRows = items.filter((i) => i.railOf === null); // แถวที่มาจากตะกร้า (ไม่นับแถวราง)
  const hiddenCount = cart.items.length - curtainRows.length; // ของในตะกร้าที่ไม่มีในแคตตาล็อกแล้ว
  // รายการที่ไม่มีขนาด (เช่น ใส่ตะกร้าไว้ก่อนหน่วยเมตรต้องกรอกกว้าง) ไม่นับรวม ต้องกรอกขนาดใหม่ก่อน
  //   แถวราง ติ๊ก/ไม่ติ๊กตามผ้าม่านของมัน (i.railOf)
  const selected = items.filter((i) => !unpicked.has(i.railOf ?? i.id) && !missingSize(i, i.price_unit));
  const selectedCurtains = selected.filter((i) => i.railOf === null); // ส่งแค่แถวผ้า server สร้างแถวรางเอง
  // จำนวนห้อง: ค่าไม่ถูกต้อง = คิดยอดเป็น 1 ห้องไว้ก่อน แต่กดต่อไม่ได้จนกว่าจะแก้
  const rooms = Number(roomText);
  const roomError = Number.isInteger(rooms) && rooms >= 1 && rooms <= MAX_ROOMS ? "" : `จำนวนห้องต้องเป็นเลข 1–${MAX_ROOMS}`;
  const roomsForPrice = roomError ? 1 : rooms;
  const summaryTotals = sumUp(selected, roomsForPrice);
  const docTotals = sumUp(selected, roomsForPrice);

  const toggle = (id: string) => setUnpicked((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // ข้อมูลลูกค้ายังไม่ครบ หรือรูปแบบผิด = ส่งไม่ได้ บอกว่าผิดตรงไหน (ครบและถูก = null)
  //   เช่น "กรุณากรอก เลขผู้เสียภาษี" · "เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"
  const problem = estimateBuyerProblem(billing);
  const buyer = cleanEstimateBuyer(billing); // แสดงบนเอกสาร + ส่งไปบันทึก (price_estimate.details.billing)

  // ปุ่ม แก้ไข / เสร็จ: กด "เสร็จ" ตอนข้อมูลยังมีปัญหา = ยังอยู่ในโหมดแก้ไข และขึ้นข้อความว่าผิดตรงไหน
  //   เช่น ติ๊กขอใบกำกับภาษีแต่ไม่กรอกเลข → ออกจากโหมดแก้ไขไม่ได้
  //   (server เช็กซ้ำด้วยกฎเดียวกัน: parseEstimateBuyer ใน lib/buyer.ts)
  function changeEditing(next: boolean) {
    if (!next && problem) {
      setTriedDone(true);
    } else {
      setTriedDone(false);
      setEditing(next);
    }
  }

  // ตัวแดงใต้ช่องที่ผิด: ขึ้นหลังกด "เสร็จ" ครั้งแรก (ระหว่างกรอกครั้งแรกไม่เตือน ไม่น่ารำคาญ)
  //   จากนั้นอัปเดตตามที่ลูกค้าพิมพ์ แก้ถูกเมื่อไหร่ตัวแดงของช่องนั้นหายเอง
  //   เช่น { phone: "เบอร์มือถือต้องเป็นตัวเลข 9-10 หลัก ขึ้นต้นด้วย 0" } · ยังไม่กด "เสร็จ" = {}
  let formErrors: Record<string, string> = {};
  if (editing && triedDone) {
    formErrors = estimateBuyerErrors(billing);
  }

  // ปุ่ม "เสร็จ" จางและกดไม่ได้ ระหว่างที่ยังมีช่องขึ้นแดง
  //   กดครั้งแรกได้เสมอ (ยังไม่เคยกด = ลูกค้ายังไม่เห็นว่าผิดช่องไหน) กดแล้วผิด → จางจนกว่าจะแก้ครบ
  const doneDisabled = triedDone && Boolean(problem);

  // ============================================================
  // บล็อก 4: ส่งใบประเมินราคา
  // ============================================================
  // ส่งแค่ product_id + ขนาด + จำนวน / server ดึงราคาจากตาราง product และคิดยอดใหม่เอง
  async function send() {
    setBusy(true); setMsg(null);
    try {
      const res = await api<{ estimate: { estimate_id: number } }>("/api/liff/estimates", {
        method: "POST",
        body: JSON.stringify({
          items: selectedCurtains.map((i) => ({ product_id: i.product_id, width: i.width, height: i.height, quantity: i.quantity, room_name: i.room, rail_id: i.rail_id, rail_qty: i.rail_qty, no_rail: i.no_rail })),
          set_count: rooms,
          billing: buyer,
        }),
      });
      cart.removeMany(selectedCurtains.map((i) => i.id));   // เอาออกจากตะกร้า
      setSentId(res.estimate.estimate_id);
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  // ส่งสำเร็จ = แทนทั้งหน้าด้วยหน้ายืนยัน ให้ลูกค้าเลือกเองว่าจะไปไหนต่อ (ไม่เด้งไปหน้าอื่นเอง)
  if (sentId) {
    return <SentScreen estimateId={sentId} />;
  }

  // ============================================================
  // บล็อก 5: ขั้น 1 สรุปราคา
  // ============================================================
  if (step === "summary") {
    return (
      <>
        <Header title="สรุปราคา" back={<Link href="/liff/catalog" aria-label="ย้อนกลับ" className="-ml-2 p-2 text-muted-foreground"><ChevronLeft size={26} /></Link>} />
        {hiddenCount > 0 && (
          <Panel className="text-sm text-amber-900 bg-amber-50 border-amber-300">
            มี {hiddenCount} รายการในตะกร้าที่ไม่มีในแคตตาล็อกแล้ว จึงไม่แสดงในใบสรุปราคา
          </Panel>
        )}
        {items.length === 0 ? (
          <Panel className="space-y-3 text-center">
            <p className="text-base text-muted-foreground">ยังไม่มีสินค้าในใบสรุปราคา</p>
            <Link href="/liff/catalog" className="inline-block rounded-xl bg-primary px-5 py-2.5 text-base font-semibold text-primary-foreground">
              เลือกสินค้าจากแคตตาล็อก
            </Link>
          </Panel>
        ) : (
          <>
            <Panel className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-bold">ข้อมูลลูกค้า</p>
                <EditToggle editing={editing} onChange={changeEditing} doneDisabled={doneDisabled} />
              </div>
              {editing ? <EstimateBuyerForm value={billing} onChange={setEdited} errors={formErrors} /> : <BuyerGrid buyer={buyer} />}
              <ItemTable items={items} unpicked={unpicked} onToggle={toggle} onRemove={cart.remove} />
              <Totals {...summaryTotals} roomInput={<RoomStepper value={roomText} onChange={setRoomText} error={roomError} />} roomError={roomError} />
              <Remarks />
            </Panel>
            <button onClick={() => { setStep("document"); setEditing(false); }} disabled={!selected.length || Boolean(roomError)}
              className="w-full bg-primary text-primary-foreground rounded-xl py-4 text-lg font-semibold disabled:opacity-50">
              จัดทำใบประเมินราคา
            </button>
          </>
        )}
      </>
    );
  }

  // ============================================================
  // บล็อก 6: ขั้น 2 ใบประเมินราคา
  // ============================================================
  return (
    <>
      <Header title="ใบประเมินราคา"
        back={<button onClick={() => setStep("summary")} aria-label="ย้อนกลับ" className="-ml-2 p-2 text-muted-foreground"><ChevronLeft size={26} /></button>}
        action={<EditToggle editing={editing} onChange={changeEditing} doneDisabled={doneDisabled} />} />

      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        {/* หัวเอกสาร */}
        <div className="bg-gradient-to-br from-[#5a3a12] to-[#2e1d08] text-white px-4 py-4 flex justify-between gap-3">
          <div>
            <p className="text-xs tracking-wider text-amber-300">ใบประเมินราคา / ESTIMATE</p>
            <p className="text-xl font-bold font-serif mt-1">ร้านผ้าม่าน</p>
          </div>
          <div className="text-right text-xs text-amber-100/90 space-y-0.5">
            <p className="font-mono text-sm text-white">ยังไม่ส่ง</p>
            <p>วันที่ {thDate(new Date().toISOString())}</p>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {editing ? <EstimateBuyerForm value={billing} onChange={setEdited} errors={formErrors} /> : <BuyerGrid buyer={buyer} />}
          <ItemTable items={selected} />
          <Totals {...docTotals} />
          <Remarks />
        </div>
      </div>

      {msg && <Panel className="text-red-700 text-base">{msg}</Panel>}
      {!editing && problem && (
        <button type="button" onClick={() => setEditing(true)}
          className="w-full text-left bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-base text-amber-900">
          {problem} <span className="font-semibold underline">กดเพื่อแก้ไข</span>
        </button>
      )}
      {/* ส่งได้เมื่อแก้ไขเสร็จ และกรอกช่องที่ต้องกรอกครบ */}
      {!editing && (
        <button type="button" onClick={send} disabled={busy || Boolean(problem) || !selected.length}
          className="w-full flex items-center justify-center gap-2 bg-emerald-600 text-white rounded-xl py-4 text-lg font-semibold active:bg-emerald-700 disabled:opacity-50">
          <Send size={20} /> {busy ? "กำลังส่ง..." : "ส่งใบประเมินราคา"}
        </button>
      )}
    </>
  );
}

// หน้าส่งสำเร็จ: บอกว่าส่งแล้ว + เลขที่ไว้อ้างอิงตอนทักร้าน + บอกว่าต้องรออะไรต่อ + ปุ่มไปต่อ
//   เช่น estimateId = 123 → "เลขที่ #123"
function SentScreen({ estimateId }: { estimateId: number }) {
  return (
    <Panel className="space-y-6 py-8 text-center">
      <div className="space-y-2">
        <CheckCircle2 size={64} className="mx-auto text-emerald-600" aria-hidden="true" />
        <h1 className="text-2xl font-bold">ส่งใบประเมินราคาแล้ว</h1>
        <p className="text-base text-muted-foreground">เลขที่ #{estimateId}</p>
      </div>

      {/* ตัดบรรทัดเอง (block) เพราะภาษาไทยไม่มีเว้นวรรค เบราว์เซอร์อาจตัดกลางคำ */}
      <p className="text-base text-muted-foreground">
        <span className="block">ร้านจะติดต่อกลับทาง LINE</span>
        <span className="block">เพื่อนัดวันเข้าไปที่สถานที่จริง</span>
      </p>

      <div className="space-y-3">
        <Link href="/liff/catalog" className="block w-full rounded-xl bg-primary py-4 text-lg font-semibold text-primary-foreground">
          เลือกสินค้าต่อ
        </Link>
        <Link href="/liff" className="block w-full rounded-xl border-2 border-primary/60 py-3 text-base font-semibold text-primary">
          กลับหน้าหลัก
        </Link>
      </div>
    </Panel>
  );
}

function Header({ title, back, action }: { title: string; back: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {back}
      <h1 className="text-2xl font-bold flex-1">{title}</h1>
      {action}
    </div>
  );
}

// ปุ่มแก้ไข / เสร็จ ของข้อมูลลูกค้า (ใช้ทั้งขั้นสรุปราคาและใบประเมินราคา)
// doneDisabled = ปุ่ม "เสร็จ" จางและกดไม่ได้ (ยังมีช่องขึ้นแดงอยู่)
function EditToggle({ editing, onChange, doneDisabled }: { editing: boolean; onChange: (editing: boolean) => void; doneDisabled: boolean }) {
  return editing ? (
    <button type="button" onClick={() => onChange(false)} disabled={doneDisabled}
      className="flex items-center gap-1.5 bg-primary text-primary-foreground rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40">
      <Check size={16} /> เสร็จ
    </button>
  ) : (
    <button type="button" onClick={() => onChange(true)}
      className="flex items-center gap-1.5 bg-card border-2 border-primary/60 text-primary rounded-lg px-3 py-1.5 text-sm font-semibold">
      <PencilLine size={16} /> แก้ไข
    </button>
  );
}

// ตารางรายการ: ส่ง onToggle = มีช่องติ๊กเลือก / ส่ง onRemove = มีปุ่มลบ (ทั้งคู่ใช้แค่ขั้นสรุปราคา)
//   มีรายการไหนระบุห้อง = แบ่งหัวข้อตามห้อง / ไม่มีเลย = รายการเรียงต่อกันแบบเดิม (ไม่มีหัวข้อ)
function ItemTable({ items, unpicked, onToggle, onRemove }: {
  items: Item[]; unpicked?: Set<string>; onToggle?: (id: string) => void; onRemove?: (id: string) => void;
}) {
  const groups = groupByRoom(items);
  const showRooms = groups.some((g) => g.room !== null);
  return (
    <div className="border-t border-border">
      <div className="flex justify-between gap-3 py-2 text-sm text-muted-foreground border-b border-border">
        <span>รายการ</span><span>รวม (฿)</span>
      </div>
      {groups.map((g) => (
        <div key={g.room ?? "no-room"}>
          {showRooms && (
            <p className={`mt-2 rounded-lg px-3 py-1.5 text-base font-bold ${g.room ? "bg-primary/10 text-foreground" : "bg-muted text-muted-foreground"}`}>
              {g.room ?? "ไม่ระบุห้อง"}
            </p>
          )}
          {g.items.map((i) => <ItemRow key={i.id} i={i} unpicked={unpicked} onToggle={onToggle} onRemove={onRemove} />)}
        </div>
      ))}
    </div>
  );
}

// 1 แถวในตารางรายการ
function ItemRow({ i, unpicked, onToggle, onRemove }: {
  i: Item; unpicked?: Set<string>; onToggle?: (id: string) => void; onRemove?: (id: string) => void;
}) {
  const size = lineArea(i, i.price_unit); // ตร.ม.รวม / เมตรรวม / null = นับชิ้น
  const noSize = missingSize(i, i.price_unit); // ไม่มีขนาด = ไม่นับรวม ติ๊กไม่ได้ ต้องไปกรอกขนาดใหม่
  const isRail = i.railOf !== null; // แถวราง: ไม่มีช่องติ๊ก/ปุ่มลบของตัวเอง ติ๊กตามผ้าม่าน
  const off = noSize || (unpicked?.has(i.railOf ?? i.id) ?? false);
  // จำนวนที่คิดเงิน + หน่วย แบบคอลัมน์ "จำนวน / หน่วย / ราคาต่อหน่วย" ของ FlowAccount
  const qty = `${size === null ? i.quantity : size.toFixed(2)} ${i.price_unit}`;
  return (
    <label className={`flex items-start gap-2 py-3 border-b border-border ${off ? "opacity-50" : ""} ${isRail && onToggle ? "pl-6" : ""}`}>
      {onToggle && !isRail && (
        <input type="checkbox" checked={!off} disabled={noSize} onChange={() => onToggle(i.id)} className="mt-1.5 w-4 h-4 accent-[var(--primary)] shrink-0" />
      )}
      <span className="flex-1 min-w-0 space-y-0.5">
        <span className="flex justify-between gap-3 text-base">
          <span className="font-medium">{i.name}</span>
          <span className="font-mono font-semibold whitespace-nowrap">{noSize ? "–" : baht(lineTotal(i, i.price_unit))}</span>
        </span>
        {noSize && (
          <span className="block text-sm text-amber-800">
            ยังไม่มีขนาด{" "}
            <Link href={`/liff/catalog/${i.product_id}/measure`} className="font-semibold underline">กรอกขนาด</Link>
            {" "}แล้วลบรายการนี้ทิ้ง
          </span>
        )}
        {/* ที่มาของจำนวน: ผ้าม่าน = กว้าง × สูง × บาน / หน่วยเมตร = กว้าง × บาน */}
        {size !== null && !noSize && (
          <span className="block text-sm text-muted-foreground">
            {sizeText(i.width, i.height, i.price_unit)} × {i.quantity} หน้าต่าง = {qty}
          </span>
        )}
        <span className="block text-sm text-muted-foreground">
          {qty} × {baht(i.unit_price)} / {i.price_unit}
        </span>
      </span>
      {/* ปุ่มลบ: เอาออกจากตะกร้าเลย / preventDefault กันกดแล้วไปติ๊กช่องเลือกของแถวนี้ (ปุ่มอยู่ใน label) */}
      {onRemove && !isRail && (
        <button type="button" aria-label={`ลบ ${i.name}`}
          onClick={(e) => { e.preventDefault(); if (confirm(`ลบ "${i.name}" ออกจากใบสรุปราคา?`)) onRemove(i.id); }}
          className="-mr-1 shrink-0 rounded-lg p-1.5 text-stone-400 active:text-red-600">
          <Trash2 size={18} />
        </button>
      )}
    </label>
  );
}

// ตัวเลือกจำนวนห้อง  [ − ] 2 [ + ]  กดปุ่มหรือพิมพ์เองก็ได้
function RoomStepper({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string }) {
  const n = Number(value) || 0;
  const set = (x: number) => onChange(String(Math.min(MAX_ROOMS, Math.max(1, x))));
  return (
    <div className={`flex items-center rounded-xl border bg-card ${error ? "border-red-400" : "border-border"}`}>
      <button type="button" onClick={() => set(n - 1)} disabled={n <= 1} aria-label="ลดจำนวนชุด"
        className="px-3 py-1.5 text-lg disabled:text-muted-foreground/40">−</button>
      <input type="text" inputMode="numeric" maxLength={2} value={value} aria-label="จำนวนชุดที่เหมือนกัน" aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="w-8 bg-transparent text-center text-base font-semibold outline-none" />
      <button type="button" onClick={() => set(n + 1)} disabled={n >= MAX_ROOMS} aria-label="เพิ่มจำนวนชุด"
        className="px-3 py-1.5 text-lg disabled:text-muted-foreground/40">+</button>
    </div>
  );
}

// ยอดรวม: ราคาต่อห้อง → ติดเหมือนกันกี่ห้อง → มูลค่าก่อน VAT / VAT / รวมทั้งสิ้น
//   ส่ง roomInput = แก้จำนวนห้องได้ (ขั้นสรุปราคา) / ไม่ส่ง = แสดงอย่างเดียว (ใบประเมินราคา โชว์เฉพาะเมื่อมากกว่า 1 ห้อง)
function Totals({ rooms, roomSubTotal, beforeVat, vat, total, roomInput, roomError }: {
  rooms: number; roomSubTotal: number; beforeVat: number; vat: number; total: number;
  roomInput?: React.ReactNode; roomError?: string;
}) {
  const showRooms = Boolean(roomInput) || rooms > 1;
  return (
    <div className="space-y-1.5 text-base">
      {showRooms && (
        <div className="space-y-1.5 border-b border-border pb-2">
          <div className="flex justify-between text-muted-foreground">
            <span>ราคาต่อชุด</span><span className="font-mono">{baht(roomSubTotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 text-muted-foreground">
            <span>ติดเหมือนกัน</span>
            <span className="flex items-center gap-2">
              {roomInput ?? <span className="font-mono">{rooms}</span>} ชุด
            </span>
          </div>
          {roomError && <p className="text-sm text-red-600" role="alert">{roomError}</p>}
        </div>
      )}
      <div className="flex justify-between text-muted-foreground"><span>มูลค่าสินค้า (ก่อน VAT 7%)</span><span className="font-mono">{baht(beforeVat)}</span></div>
      <div className="flex justify-between text-muted-foreground"><span>ภาษีมูลค่าเพิ่ม (VAT 7%)</span><span className="font-mono">{baht(vat)}</span></div>
      <div className="flex justify-between items-baseline border-t-2 border-foreground/80 pt-2">
        <span className="text-lg font-bold">รวมทั้งสิ้น (รวม VAT)</span>
        <span className="text-2xl font-bold font-mono text-primary">{baht(total)}</span>
      </div>
    </div>
  );
}

function Remarks() {
  return (
    <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-0.5">
      <li>เป็นราคาประเมิน ร้านจะวัดขนาดหน้างานจริงก่อนออกใบเสนอราคา</li>
      <li>ชำระมัดจำ 50% ก่อนติดตั้ง ส่วนที่เหลือชำระหลังติดตั้งเสร็จ</li>
    </ul>
  );
}
