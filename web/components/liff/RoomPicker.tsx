"use client";
// แถบเลือกห้องที่ติดตั้ง (ไม่บังคับ) + หน้าต่างเลือกห้องที่เลื่อนขึ้นจากด้านล่าง
//   วางไว้หน้าแคตตาล็อก หน้ากรอกขนาด และหน้าสินค้า: ของที่กดใส่ตะกร้าหลังจากนี้จะติดชื่อห้องที่เลือก
//   ไม่เลือกก็ใส่ตะกร้าได้ตามปกติ (= ไม่ระบุห้อง)
import { useState } from "react";
import { Check, MapPin, X } from "lucide-react";
import { useCart } from "@/components/liff/CartProvider";
import { MAX_ROOM_NAME, ROOM_SUGGESTIONS, cleanRoomName } from "@/lib/room";

// ============================================================
// บล็อก 1: แถบที่เห็นในหน้า (กดแล้วเปิดหน้าต่างเลือกห้อง)
// ============================================================
export function RoomBar() {
  const { room } = useCart();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={`flex w-full items-center gap-3 rounded-2xl border bg-white px-3 py-2.5 text-left ${room ? "border-primary/40" : "border-dashed border-stone-300"}`}>
        <MapPin size={20} className={room ? "text-primary" : "text-stone-500"} aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-stone-500">ห้องที่ติดตั้ง (ไม่บังคับ)</span>
          <span className="truncate text-base font-semibold text-stone-900">{room || "ยังไม่ระบุห้อง"}</span>
        </span>
        <span className="shrink-0 rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary">
          {room ? "เปลี่ยน" : "ระบุห้อง"}
        </span>
      </button>
      {open && <RoomSheet onClose={() => setOpen(false)} />}
    </>
  );
}

// ============================================================
// บล็อก 2: หน้าต่างเลือกห้อง
//   ตัวเลือก = ไม่ระบุห้อง / ห้องที่มีของในตะกร้าแล้ว / เพิ่มห้องใหม่ (ปุ่มลัด หรือพิมพ์เอง)
// ============================================================
function RoomSheet({ onClose }: { onClose: () => void }) {
  const { items, room, setRoom } = useCart();
  const [text, setText] = useState("");

  // ห้องที่มีของอยู่ในตะกร้าแล้ว (ไม่ซ้ำ เรียงตามที่ใส่ก่อน) + นับว่ามีกี่รายการ
  const usedRooms = [...new Set(items.map((i) => i.room).filter((r): r is string => Boolean(r)))];
  const countIn = (name: string) => items.filter((i) => i.room === name).length;
  // ห้องที่เลือกอยู่แต่ยังไม่มีของ ก็ให้เห็นในรายการด้วย
  const rooms = room && !usedRooms.includes(room) ? [...usedRooms, room] : usedRooms;
  // ปุ่มลัดที่ยังไม่มีในรายการ
  const suggestions = ROOM_SUGGESTIONS.filter((s) => !rooms.includes(s));
  const typed = cleanRoomName(text);

  function choose(name: string) {
    setRoom(name);
    onClose();
  }

  return (
    <>
      {/* พื้นหลังมืด กดแล้วปิด */}
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-black/40" />
      <div role="dialog" aria-modal="true" aria-label="เลือกห้องที่ติดตั้ง"
        className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[85vh] max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-4 pb-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">ติดตั้งที่ห้องไหน</h2>
            <p className="text-sm text-stone-500">ไม่บังคับ ไม่เลือกก็เพิ่มของได้เลย</p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-stone-500">
            <X size={22} />
          </button>
        </div>

        <div className="space-y-2">
          <RoomOption label="ไม่ระบุห้อง" selected={room === ""} onClick={() => choose("")} />
          {rooms.map((r) => (
            <RoomOption key={r} label={r} note={`${countIn(r)} รายการ`} selected={room === r} onClick={() => choose(r)} />
          ))}
        </div>

        <div className="space-y-2.5 border-t border-stone-100 pt-4">
          <label htmlFor="new-room" className="block text-base font-semibold">เพิ่มห้องใหม่</label>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => choose(s)}
                  className="rounded-full border border-stone-200 bg-stone-50 px-3.5 py-1.5 text-sm text-stone-800 active:bg-stone-100">
                  {s}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            {/* maxLength = ขนาดคอลัมน์ในฐานข้อมูล server ตรวจซ้ำอีกชั้น */}
            <input id="new-room" type="text" value={text} maxLength={MAX_ROOM_NAME}
              onChange={(e) => setText(e.target.value)} placeholder="หรือพิมพ์เอง เช่น ประตูระเบียง"
              className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-base outline-none focus:border-primary" />
            <button type="button" disabled={!typed} onClick={() => typed && choose(typed)}
              className="shrink-0 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white disabled:bg-stone-300">
              ใช้ห้องนี้
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function RoomOption({ label, note, selected, onClick }: { label: string; note?: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left ${selected ? "border-2 border-primary bg-primary/10" : "border border-stone-200 bg-white"}`}>
      <span className="flex flex-1 flex-col">
        <span className="text-base font-semibold">{label}</span>
        {note && <span className="text-sm text-stone-500">{note}</span>}
      </span>
      {selected && <Check size={20} className="text-primary" aria-label="เลือกอยู่" />}
    </button>
  );
}
