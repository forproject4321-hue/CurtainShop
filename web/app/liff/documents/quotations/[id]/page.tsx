"use client";
// ตรวจสอบและอนุมัติใบเสนอราคา (Activity Diagram 3-4, ขอบเขต 1.3.3.3)
//   ข้อมูลถูกต้อง = กดอนุมัติ -> ร้านส่งใบสัญญาต่อ
//   ไม่ต้องการแล้ว = กดไม่อนุมัติ (จบ เปลี่ยนกลับไม่ได้)
//   ข้อมูลไม่ถูกต้อง = กดแจ้งแก้ไข ร้านจึงแก้ไขใบเสนอราคาได้ (Use Case 15 Alternate Flow)
import { use, useState } from "react";
import { Check, CheckCircle2, PencilLine, X, XCircle } from "lucide-react";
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
  status: string;                     // pending / changes_requested / accepted / rejected
  change_request_note: string | null; // ข้อความที่แจ้งแก้ · ไม่มีเรื่องค้าง = null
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
  const { data, error, reload } = useLiffData<{ quotation: Quotation; items: Item[]; link_ok: boolean }>(`/api/liff/quotations/${id}`);
  
  // กำลังถามยืนยันเรื่องไหน: "approve" = อนุมัติ · "reject" = ไม่อนุมัติ · null = ยังไม่ได้กด
  const [asking, setAsking] = useState<"approve" | "reject" | null>(null);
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
      setAsking(null);
      reload();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  async function reject() {
    setBusy(true); setMsg(null);
    try {
      await api(`/api/liff/quotations/${id}/reject`, { method: "POST" });
      setAsking(null);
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

      {/* กล่องบนสุด บอกสถานะ (ดูจาก status) */}
      {q.status === "accepted" && (
        <Panel className="flex items-center gap-3 border-2 border-emerald-200 bg-emerald-50">
          <CheckCircle2 size={32} className="text-emerald-600 shrink-0" />
          <div>
            <p className="text-lg font-semibold text-emerald-800">อนุมัติแล้ว</p>
            {q.confirmed_at && <p className="text-sm text-emerald-900">เมื่อ {thDate(q.confirmed_at, true)} · ร้านจะส่งใบสัญญาให้เซ็น</p>}
          </div>
        </Panel>
      )}
      {q.status === "rejected" && (
        <Panel className="flex items-center gap-3 border-2 border-red-200 bg-red-50">
          <XCircle size={32} className="text-red-600 shrink-0" />
          <div>
            <p className="text-lg font-semibold text-red-800">ไม่อนุมัติ</p>
            <p className="text-sm text-red-900">ถ้าต้องการสั่งใหม่ กรุณาติดต่อร้านทางแชท</p>
          </div>
        </Panel>
      )}
      {q.status === "pending" && (
        <Panel className="border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          กรุณาตรวจสอบรายการและขนาดด้านล่าง ถ้าถูกต้องกด <b>“อนุมัติ”</b> ท้ายหน้า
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

      {/* กด "ดูเอกสาร" แล้วเปิดไม่ได้ = บอกให้ชัดว่าที่เห็นในหน้านี้คือข้อมูลสรุปจากระบบร้าน */}
      {pdfError && (
        <Panel className="space-y-1 border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          <p className="font-semibold">เอกสารฉบับทางการยังเปิดไม่ได้ในขณะนี้ นี่คือข้อมูลสรุป</p>
          <p className="text-sm">รายการและยอดเงินด้านบนตรงกับใบเสนอราคาฉบับทางการ กรุณาลองเปิดอีกครั้งภายหลัง</p>
        </Panel>
      )}
      {/* เปิดหน้าแชร์ของ FA ในเบราว์เซอร์ของเครื่อง ลูกค้าดาวน์โหลด PDF จากหน้านั้นเอง */}
      <DocButton docType="quotations" recordId={q.record_id} label="ดูเอกสาร" onError={setPdfError} />

      {/* แจ้งแก้ไขแล้ว รอร้านแก้ = ยังอนุมัติไม่ได้ */}
      {q.status === "changes_requested" && (
        <Panel className="space-y-1 border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
          <p className="text-lg font-semibold">แจ้งแก้ไขแล้ว รอร้านแก้ไข</p>
          <p>“{q.change_request_note}”</p>
          <p className="text-sm">ร้านจะส่งใบเสนอราคาฉบับแก้ไขให้ตรวจสอบอีกครั้ง</p>
        </Panel>
      )}

      {q.status === "pending" && (
        <section className="space-y-3 pt-1">
          {msg && <Panel className="text-red-700 text-base">{msg}</Panel>}
          {/* ลิงก์เอกสารเสีย (เช็กตอนเปิดหน้า) = ห้ามกด */}
          {!data.link_ok && (
            <Panel className="space-y-1 border-2 border-amber-300 bg-amber-50 text-base text-amber-900">
              <p className="font-semibold">ยังอนุมัติไม่ได้ เพราะเปิดเอกสารไม่ได้</p>
              <p className="text-sm">กรุณาติดต่อร้านทางแชท</p>
            </Panel>
          )}

          {/* ปุ่มคู่ สีเดียวกับป้ายสถานะ: อนุมัติ = เขียวทึบ (ปุ่มหลัก เด่นกว่า) · ไม่อนุมัติ = พื้นขาว ตัวแดง (ไม่แย่งสายตา) */}
          {data.link_ok && asking === null && (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setAsking("reject")}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-4 text-lg font-semibold text-red-600 shadow-sm active:bg-red-50">
                <X size={20} /> ไม่อนุมัติ
              </button>
              <button onClick={() => setAsking("approve")}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-4 text-lg font-semibold text-white shadow-sm active:bg-emerald-700">
                <Check size={20} /> อนุมัติ
              </button>
            </div>
          )}

          {/* ถามยืนยันก่อน: กดแล้วเปลี่ยนกลับไม่ได้ กันลูกค้ากดพลาด */}
          {asking === "approve" && (
            <Panel className="space-y-3 border-2 border-emerald-300">
              <p className="text-lg font-semibold text-center">อนุมัติใบเสนอราคานี้ ยอด {baht(total)} ?</p>
              <p className="text-sm text-center text-muted-foreground">อนุมัติแล้วแก้ไขไม่ได้</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setAsking(null)} disabled={busy}
                  className="border-2 border-border rounded-xl py-3 text-lg font-semibold">ยกเลิก</button>
                <button onClick={confirm} disabled={busy}
                  className="bg-emerald-600 text-white rounded-xl py-3 text-lg font-semibold disabled:opacity-50">
                  {busy ? "กำลังอนุมัติ..." : "อนุมัติ"}
                </button>
              </div>
            </Panel>
          )}
          {asking === "reject" && (
            <Panel className="space-y-3 border-2 border-red-300">
              <p className="text-lg font-semibold text-center">ไม่อนุมัติใบเสนอราคานี้ ?</p>
              <p className="text-sm text-center text-muted-foreground">ไม่อนุมัติแล้วเปลี่ยนใจไม่ได้ ถ้าแค่ข้อมูลผิด ให้กด “แจ้งแก้ไข” แทน</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setAsking(null)} disabled={busy}
                  className="border-2 border-border rounded-xl py-3 text-lg font-semibold">ยกเลิก</button>
                <button onClick={reject} disabled={busy}
                  className="bg-red-600 text-white rounded-xl py-3 text-lg font-semibold disabled:opacity-50">
                  {busy ? "กำลังส่ง..." : "ไม่อนุมัติ"}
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
