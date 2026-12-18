"use client";
// ตรวจสอบและยืนยันใบเสนอราคา (Activity Diagram 3-4, ขอบเขต 1.3.3.3)
//   ข้อมูลถูกต้อง = กดยืนยัน -> ร้านออกใบแจ้งหนี้มัดจำต่อ
//   ข้อมูลไม่ถูกต้อง = กดแจ้งแก้ไข ร้านจึงแก้ไขใบเสนอราคาได้ (Use Case 15 Alternate Flow)
import { use, useState } from "react";
import { CheckCircle2, PencilLine } from "lucide-react";
import { baht, thDate } from "@/components/admin/ui";
import { useApi, useLiffData } from "@/components/liff/LiffProvider";
import { DocButton } from "@/components/liff/DocButton";
import { PageTitle, Panel, Tag } from "@/components/liff/ui";
import { BuyerGrid, type Buyer } from "@/components/liff/BuyerInfo";
import { billedQuantity, isAreaUnit, lineTotal, usesSize } from "@/lib/pricing";
import { splitVat } from "@/lib/documents";

type Quotation = 
{ quotation_id: number; 
  serial: string | null; 
  record_id: string | null; 
  total_amount: string; 
  deposit_amount: string; 
  created_at: string; 
  confirmed_at: string | null; 
  project_name: string | null; 
  set_count: number; 
  change_request: { 
                    note: string; requested_at: string 
                  } | null; 
  buyer: Buyer | null 
};
type Item = 
{ quotation_item_id: number; 
  name: string; 
  price_unit: string; 
  width: string | null; 
  height: string | null; 
  quantity: number; 
  unit_price: string 
};

export default function QuotationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const api = useApi();
  const { data, error, reload } = useLiffData<{ quotation: Quotation; items: Item[] }>(`/api/liff/quotations/${id}`);
  
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState("");
  const [pdfError, setPdfError] = useState(""); // เปิด PDF จาก FlowAccount ไม่ได้ (เช่น FlowAccount ล่ม 502/503)

  async function requestChange() {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/liff/quotations/${id}/request-change`, { method: "POST", body: JSON.stringify({ note }) });
      setReporting(false);
      reload();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  async function confirm() {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/liff/quotations/${id}/confirm`, { method: "POST" });
      setAsking(false);
      reload();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  const back = "/liff/documents?type=quotations";
  if (error) return <><PageTitle title="ใบเสนอราคา" back={back} /><Panel className="text-red-700 text-base">{error}</Panel></>;
  if (!data) return <Panel className="text-center text-muted-foreground">กำลังโหลด...</Panel>;

  const { quotation: q, items } = data;
  const setCount = q.set_count || 1;
  const roomSubTotal = items.reduce((s, i) => s + lineTotal(i, i.price_unit), 0);
  const total = Number(q.total_amount); // ราคาร้านรวม VAT แล้ว
  const { beforeVat, vat } = splitVat(total); // แยก VAT ออกจากยอดรวมไว้โชว์
  const deposit = Number(q.deposit_amount);

  return (
    <>
      <PageTitle title={`ใบเสนอราคา ${q.serial ?? `#${q.quotation_id}`}`} back={back}
        sub={`${thDate(q.created_at)}${q.project_name ? ` · ${q.project_name}` : ""}`} />

      {q.confirmed_at ? (
        <Panel className="flex items-center gap-3 border-2 border-emerald-200 bg-emerald-50">
          <CheckCircle2 size={32} className="text-emerald-600 shrink-0" />
          <div>
            <p className="text-lg font-semibold text-emerald-800">ยืนยันแล้ว</p>
            <p className="text-sm text-emerald-900">เมื่อ {thDate(q.confirmed_at, true)} · ร้านจะส่งใบแจ้งหนี้มัดจำให้</p>
          </div>
        </Panel>
      ) : (
        <Panel className="border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          กรุณาตรวจสอบรายการและขนาดด้านล่าง ถ้าถูกต้องกด <b>“ยืนยันใบเสนอราคา”</b> ท้ายหน้า
        </Panel>
      )}

      {/* ผู้ซื้อบนเอกสาร: ชุดเดียวกับที่ลูกค้ากรอกในใบประเมินราคา (แสดงด้วย BuyerGrid ตัวเดียวกัน) */}
      {q.buyer && (
        <Panel className="space-y-3">
          <p className="text-lg font-semibold">ข้อมูลลูกค้า</p>
          <BuyerGrid buyer={q.buyer} />
        </Panel>
      )}

      {/* รายการสินค้า (ราคาต่อ 1 ชุด) */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">รายการสินค้า{setCount > 1 ? " (ต่อ 1 ชุด)" : ""}</h2>
          {setCount > 1 && <Tag tone="blue">ติดเหมือนกัน {setCount} ชุด</Tag>}
        </div>
        {/* หน้าตาเดียวกับใบสรุปราคา (app/liff/estimate/page.tsx) แต่ดูอย่างเดียว: ไม่มีช่องติ๊ก / ปุ่มลบ */}
        <Panel className="py-1">
          {items.map((i) => {
            // จำนวนที่คิดเงิน + หน่วย เช่น "5.03 หลา" / "2.00 เมตร" · ชิ้น/ชุด = จำนวนชิ้น "2 ชุด"
            const billed = billedQuantity(i, i.price_unit);
            let qty = `${i.quantity} ${i.price_unit}`;
            if (usesSize(i.price_unit)) {
              qty = `${billed.toFixed(2)} ${i.price_unit}`;
            }
            // ที่มาของจำนวน: ผ้าม่าน = กว้าง × สูง × หน้าต่าง / ราง = กว้าง × หน้าต่าง / ชิ้น-ชุด = ไม่มี
            //   "กว้าง 1 × สูง 1 ม. × 2 หน้าต่าง = 5.03 หลา" · "กว้าง 1 ม. × 2 หน้าต่าง = 2.00 เมตร"
            let size: string | null = null;
            if (isAreaUnit(i.price_unit)) {
              size = `กว้าง ${Number(i.width)} × สูง ${Number(i.height)} ม. × ${i.quantity} หน้าต่าง = ${qty}`;
            } else if (usesSize(i.price_unit)) {
              size = `กว้าง ${Number(i.width)} ม. × ${i.quantity} หน้าต่าง = ${qty}`;
            }
            return (
              <div key={i.quotation_item_id} className="space-y-0.5 py-3 border-b border-border last:border-b-0">
                <div className="flex justify-between gap-3 text-base">
                  <span className="font-medium">{i.name}</span>
                  <span className="font-mono font-semibold whitespace-nowrap">{baht(lineTotal(i, i.price_unit))}</span>
                </div>
                {size !== null && <p className="text-sm text-muted-foreground">{size}</p>}
                <p className="text-sm text-muted-foreground">{qty} × {baht(i.unit_price)} / {i.price_unit}</p>
              </div>
            );
          })}
        </Panel>
      </section>

      {/* สรุปยอด */}
      <Panel className="space-y-2 text-base">
        {setCount > 1 && <Row label="รวมต่อ 1 ชุด" value={baht(roomSubTotal)} />}
        {setCount > 1 && <Row label="ติดเหมือนกัน" value={`× ${setCount} ชุด`} />}
        <Row label="มูลค่าสินค้า (ก่อน VAT 7%)" value={baht(beforeVat)} />
        <Row label="ภาษีมูลค่าเพิ่ม (VAT 7%)" value={baht(vat)} />
        <div className="flex justify-between items-baseline border-t-2 border-border pt-3">
          <span className="text-lg font-semibold">รวมทั้งสิ้น (รวม VAT)</span>
          <span className="text-2xl font-bold font-mono text-primary">{baht(total)}</span>
        </div>
        <Row label="มัดจำ (ชำระก่อนติดตั้ง)" value={baht(deposit)} />
        <Row label="คงเหลือ (ชำระหลังติดตั้ง)" value={baht(total - deposit)} />
      </Panel>

      {/* ขอลิงก์จาก FA ไม่ได้ = บอกให้ชัดว่าที่เห็นในหน้านี้คือข้อมูลสรุปจากระบบร้าน
          TODO: ตอนนี้ยังยืนยันได้ตามปกติ ต้องเปลี่ยนเป็น ห้ามยืนยัน ถ้าลิงก์เสีย หรือใบสัญญาแอดมินยังไม่ได้ตรวจ
            pdfError มีค่าเฉพาะตอนกด "ดูเอกสาร" แล้วเปิดไม่ได้ → ต้องเช็กสถานะลิงก์ตั้งแต่เปิดหน้า
            ต้องเช็กที่ API confirm ด้วย (ดู TODO ใน app/api/liff/quotations/[id]/confirm/route.ts) */}
      {pdfError && (
        <Panel className="space-y-1 border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          <p className="font-semibold">เอกสารฉบับทางการยังเปิดไม่ได้ในขณะนี้ นี่คือข้อมูลสรุป</p>
          <p className="text-sm">รายการและยอดเงินด้านบนตรงกับใบเสนอราคาฉบับทางการ กรุณาลองเปิดอีกครั้งภายหลัง</p>
        </Panel>
      )}
      {/* เปิดหน้าแชร์ของ FA ในเบราว์เซอร์ของเครื่อง ลูกค้าดาวน์โหลด PDF จากหน้านั้นเอง */}
      <DocButton docType="quotations" recordId={q.record_id} label="ดูเอกสาร" onError={setPdfError} />

      {/* แจ้งแก้ไขแล้ว รอร้านแก้ = ยังยืนยันไม่ได้ */}
      {!q.confirmed_at && q.change_request && (
        <Panel className="space-y-1 border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          <p className="text-lg font-semibold">แจ้งแก้ไขแล้ว รอร้านแก้ไข</p>
          <p>“{q.change_request.note}”</p>
          <p className="text-sm">ร้านจะส่งใบเสนอราคาฉบับแก้ไขให้ตรวจสอบอีกครั้ง</p>
        </Panel>
      )}

      {!q.confirmed_at && !q.change_request && (
        <section className="space-y-3 pt-1">
          {msg && <Panel className="text-red-700 text-base">{msg}</Panel>}
          {/* TODO: ลิงก์เสีย หรือใบสัญญาแอดมินยังไม่ได้ตรวจ → ปิดปุ่มนี้ (disabled) แล้วบอกเหตุผล */}
          {!asking ? (
            <button onClick={() => setAsking(true)}
              className="w-full bg-primary text-primary-foreground rounded-xl py-4 text-lg font-semibold">
              ยืนยันใบเสนอราคา
            </button>
          ) : (
            <Panel className="space-y-3 border-2 border-primary">
              <p className="text-lg font-semibold text-center">ยืนยันใบเสนอราคานี้ ยอด {baht(total)} ?</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setAsking(false)} disabled={busy}
                  className="border-2 border-border rounded-xl py-3 text-lg font-semibold">ยกเลิก</button>
                <button onClick={confirm} disabled={busy}
                  className="bg-primary text-primary-foreground rounded-xl py-3 text-lg font-semibold disabled:opacity-50">
                  {busy ? "กำลังยืนยัน..." : "ยืนยัน"}
                </button>
              </div>
            </Panel>
          )}
          {!reporting ? (
            <button onClick={() => setReporting(true)}
              className="w-full flex items-center justify-center gap-2 text-muted-foreground rounded-xl py-3 text-base font-medium underline underline-offset-4 active:bg-muted">
              <PencilLine size={18} /> ข้อมูลไม่ถูกต้อง แจ้งแก้ไข
            </button>
          ) : (
            <Panel className="space-y-3 border-2 border-amber-300">
              <p className="text-lg font-semibold">ต้องแก้ไขอะไร?</p>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3}
                placeholder="เช่น เขียนชื่อในใบเสนอราคาผิด"
                className="w-full border-2 border-border rounded-xl p-3 text-base" />
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setReporting(false)} disabled={busy}
                  className="border-2 border-border rounded-xl py-3 text-lg font-semibold">ยกเลิก</button>
                <button onClick={requestChange} disabled={busy || !note.trim()}
                  className="bg-primary text-primary-foreground rounded-xl py-3 text-lg font-semibold disabled:opacity-50">
                  {busy ? "กำลังส่ง..." : "ส่งให้ร้าน"}
                </button>
              </div>
            </Panel>
          )}
        </section>
      )}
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
