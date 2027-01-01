"use client";
// ตะกร้า (ใบสรุปราคาที่ยังไม่ส่ง) ใบเดียวใช้ทุกหน้าใต้ /liff
// - ของจริงอยู่ใน state "items" ทุกอย่างบนจออ่านจากตัวนี้
// - localStorage เป็นที่สำรอง: อ่านครั้งเดียวตอนเปิดแอป และเขียนตามทุกครั้งที่ตะกร้าเปลี่ยน (ปิดแอปแล้วไม่หาย)
// - เก็บแค่ของที่ลูกค้าเลือก ไม่เก็บราคา (server คำนวณราคาใหม่ตอนยืนยัน)
import { createContext, useContext, useEffect, useState } from "react";
import { MAX_QTY } from "@/lib/quantity";

// ของ 1 รายการ: ชิ้น/ชุดไม่มีขนาด / ผ้าม่านมีกว้าง x สูง / หน่วยเมตรมีแค่กว้าง (หน่วยเป็นเมตร)
export type CartItem = {
  key: string;        // ไว้ลบหรือแก้ทีละรายการ
  product_id: number;
  quantity: number;
  width?: number;
  height?: number;
  room?: string;      // ห้องที่ติดตั้ง (ไม่บังคับ) ไม่มี = ไม่ระบุห้อง
  rail_id?: number;   // รางพิเศษ (product_id ของราง) ไม่มี = รางมาตรฐาน / ใช้กับผ้าม่านเท่านั้น
  rail_qty?: number;  // จำนวนราง เฉพาะรางที่ขายเป็นชุด (ลูกค้ากรอกเอง) ไม่มี = คิดตามความกว้าง
  no_rail?: boolean;  // true = ลูกค้าไม่เอาราง / ไม่มี = เอาราง
};

type Cart = {
  items: CartItem[];
  room: string;                                 // ห้องที่กำลังใส่ของ ("" = ไม่ระบุห้อง) ของที่กดใส่จะติดชื่อห้องนี้ไป
  setRoom: (room: string) => void;
  count: number;                                // จำนวน "รายการ" (บรรทัดในใบสรุปราคา) ไว้แสดงบนไอคอนตะกร้า
  loaded: boolean;                              // อ่าน localStorage เสร็จแล้วหรือยัง (แยก "ว่างจริง" กับ "ยังโหลดไม่เสร็จ")
  lastAddAt: number;                            // เวลาที่ใส่ของสำเร็จครั้งล่าสุด (รวมกรณีเพิ่มจำนวนรายการเดิม) ใช้สั่งจุดแดงให้เด้ง
  add: (item: Omit<CartItem, "key">) => void;   // ปุ่มเข้าตะกร้าทุกที่เรียกตัวนี้
    addMany: (items: Omit<CartItem, "key" | "room">[]) => void; // ใส่หลายรายการพร้อมกัน (เรียก add วนไม่ได้ เพราะแต่ละครั้งเห็นตะกร้าเดิม)
  remove: (key: string) => void;
  removeMany: (keys: string[]) => void;         // ลบหลายรายการพร้อมกัน (เรียก remove วนหลายครั้งไม่ได้ เพราะแต่ละครั้งเห็นตะกร้าเดิม)
  clear: () => void;                            // เรียกหลังส่งใบประเมินสำเร็จ
};

const CartContext = createContext<Cart | null>(null);
const STORAGE_KEY = "estimate-draft";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [lastAddAt, setLastAddAt] = useState(0);
  // ห้องที่กำลังใส่ของ ไม่เก็บลง localStorage: เปิดแอปใหม่ = เริ่มที่ "ไม่ระบุห้อง" (ไม่บังคับเลือกอยู่แล้ว)
  const [room, setRoom] = useState("");

  // เปิดแอป: โหลดตะกร้าเดิมจากเครื่อง (ทำใน useEffect เพราะตอน render บน server ไม่มี localStorage)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // ESLint เตือนเรื่อง setState ใน effect แต่กรณีนี้ตั้งใจ: localStorage อ่านได้หลังหน้าโหลดในเบราว์เซอร์แล้วเท่านั้น
      // ถ้าอ่านตั้งแต่ useState(...) หน้าแรกที่ render บน server (ตะกร้าว่าง) จะไม่ตรงกับในเบราว์เซอร์ แล้ว React error
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setItems(JSON.parse(saved));
    } catch {
      // ข้อมูลเสียหรือเบราว์เซอร์ไม่ให้ใช้ localStorage → เริ่มตะกร้าว่าง
    }
    setLoaded(true);
  }, []);

  // อัปเดตตะกร้า + บันทึกลงเครื่อง
  function save(next: CartItem[]) {
    setItems(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // บันทึกไม่ได้ (เช่น โหมดส่วนตัว) ตะกร้ายังใช้ได้จนกว่าจะปิดแอป
    }
  }

  function add(newItem: Omit<CartItem, "key" | "room">) {
    // ติดชื่อห้องที่กำลังใส่อยู่ไปกับของ (ไม่ได้เลือกห้อง = ไม่ใส่ช่อง room)
    const item = { ...newItem, room: room || undefined };
    // อุปกรณ์ชิ้นเดิม (ไม่มีขนาด) ห้องเดียวกัน → รวมจำนวนเข้ารายการเดิม ไม่เกิน MAX_QTY
    const same = items.find((i) => i.product_id === item.product_id && i.width == null && item.width == null && i.room === item.room);
    if (same) {
      const quantity = Math.min(MAX_QTY, same.quantity + item.quantity);
      if (quantity === same.quantity) return; // เต็ม MAX_QTY แล้ว เพิ่มไม่ได้ → ไม่เด้ง
      save(items.map((i) => (i === same ? { ...i, quantity } : i)));
      setLastAddAt(Date.now()); // เลขรายการเท่าเดิม แต่จุดแดงเด้งให้รู้ว่ากดแล้ว
      return;
    }
    // ผ้าม่าน หรือของใหม่ → รายการใหม่ (ผ้าเดียวกันคนละหน้าต่าง = คนละรายการ) เลขเพิ่ม 1
    save([...items, { ...item, key: crypto.randomUUID() }]);
    setLastAddAt(Date.now());
  }
   // ใส่หลายรายการพร้อมกัน (หน้ากรอกขนาด: หลายหน้าต่างในครั้งเดียว) บันทึกครั้งเดียว ไม่ทับกัน
  function addMany(newItems: Omit<CartItem, "key" | "room">[]) {
    const added = newItems.map((item) => ({
      ...item,
      room: room || undefined,
      key: crypto.randomUUID(),
    }));
    save([...items, ...added]);
    setLastAddAt(Date.now());
  }
  const value: Cart = {
    items,
    room,
    setRoom,
    count: items.length,
    loaded,
    lastAddAt,
    add,
    addMany,
    remove: (key) => save(items.filter((i) => i.key !== key)),
    removeMany: (keys) => save(items.filter((i) => !keys.includes(i.key))),
    clear: () => save([]),
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart ต้องอยู่ใน CartProvider");
  return cart;
}
