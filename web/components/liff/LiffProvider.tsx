"use client";
// ไฟล์นี้: login LINE ครั้งเดียวตอนเปิดแอป แล้วแจกฟังก์ชัน api (แนบ token ให้แล้ว) ให้ทุกหน้า LIFF ใช้
// ไม่ได้ตั้ง NEXT_PUBLIC_LIFF_ID = โหมดทดสอบในเบราว์เซอร์ธรรมดา (เซิร์ฟเวอร์ใช้ LIFF_MOCK)
import { createContext, useCallback, useContext, useEffect, useState } from "react";

const LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID;

// path = URL ของ API เช่น "/api/liff/me"
// init = ตัวเลือกของ fetch (method, body, headers) ไม่เกี่ยวกับ liff.init / ไม่ใส่ = GET
// T    = ชนิดข้อมูลที่ API คืนมา ใส่ตอนเรียก เช่น api<Me>("/api/liff/me")
type Api = <T>(path: string, init?: RequestInit) => Promise<T>;
// context = กล่องเก็บ api ไว้ให้ทุกหน้าหยิบไปใช้ ไม่ต้องส่ง props ต่อกันทีละชั้น
const LiffContext = createContext<Api | null>(null);

export function LiffProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(!LIFF_ID);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!LIFF_ID) return;
    import("@line/liff").then(async ({ default: liff }) => {
      await liff.init({ liffId: LIFF_ID });
      if (!liff.isLoggedIn()) return liff.login(); // เปิดนอกแอป LINE = ไปหน้า login ของ LINE
      // LIFF คืน ID token ที่แคชไว้แม้หมดอายุแล้ว (อายุ ~1 ชม.) = LINE verify ไม่ผ่าน ต้อง login ใหม่ให้ได้ token ใหม่
      const exp = liff.getDecodedIDToken()?.exp;
      if (exp && exp * 1000 < Date.now()) { //token line หน่วยเปนวิ แต่ js เปน มิลลี
        liff.logout();
        return liff.login({ redirectUri: location.href });
      }
      setToken(liff.getIDToken());
      setReady(true);
    }).catch(() => setError(true));
  }, []);

  // api = ตัวยิงหลังบ้าน: แนบ token → ยิง → เช็กผล → สำเร็จส่งข้อมูลกลับ / พลาดโยน error
  //   เช่น api("/api/liff/me") → { customer_id: 3, ... }
  //   หลังบ้านตอบ 404 { error: "ไม่พบใบเสนอราคา" } → throw Error("ไม่พบใบเสนอราคา")
  // useCallback: ใช้ api ตัวเดิมไปเรื่อยๆ จนกว่า token จะเปลี่ยน
  //   ไม่ใส่ = ทุกครั้งที่ render ได้ api ตัวใหม่ → useEffect ที่ดู [api] รันซ้ำ → ยิง API วนไม่จบ
  const api: Api = useCallback(async (path, init) => {
    // บล็อก 1: เตรียม header
    const headers: Record<string, string> = {};
    // ไม่ใช่ไฟล์ → ใส่ Content-Type เป็น JSON / เป็นไฟล์ → ไม่ใส่ เพราะเบราว์เซอร์ต้องใส่ "multipart/form-data; boundary=..." เอง
    const isFile = init?.body instanceof FormData; 
    if (!isFile) {
      headers["Content-Type"] = "application/json";
    }
    // มี token → แนบไป ให้หลังบ้านเอาไปถาม LINE ว่าเป็นลูกค้าคนไหน / ไม่มี (โหมดทดสอบ) → ไม่แนบ
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    // บล็อก 2: ยิงหลังบ้าน
    //   path = ยิงไปที่ไหน / init = ส่งอะไร (method, body) หน้าไม่ส่งมา = GET
    const res = await fetch(path, {
      ...init, //ก๊อปทุกอย่างที่หน้าส่งมา เช่น method: "POST", body: ...
      headers: { ...headers, ...init?.headers }, //headerด้านบนและหน้าอื่นๆถ้ามี
    });

    // บล็อก 3: อ่านผลที่หลังบ้านตอบมา
    let data;
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    // บล็อก 4: เช็กผล → พลาด = โยน error ให้หน้าที่เรียกไปแสดง / สำเร็จ = ส่งข้อมูลกลับ
    //   ข้อความใช้ของหลังบ้านก่อน (data.error) ไม่มีค่อยใช้ข้อความกลาง
    if (!res.ok) {
      throw new Error(data.error ?? "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
    }
    return data;
  }, [token]);

  if (error) return <Center>ไม่สามารถเข้าสู่ระบบได้</Center>;
  if (!ready) return <Center>กำลังเข้าสู่ระบบ...</Center>;
  return <LiffContext.Provider value={api}>{children}</LiffContext.Provider>;
}

// useApi = หยิบ api ออกจากกล่อง ใช้ตอน "กดปุ่มแล้วส่งข้อมูล" เช่น ยืนยัน / แจ้งแก้ไข / อัปโหลดสัญญา
//   หน้าที่ไม่ได้อยู่ใต้ LiffProvider (เช่น หน้าแอดมิน) หยิบแล้วได้ null → แจ้ง error ให้รู้ว่าเรียกผิดที่
export function useApi() {
  const api = useContext(LiffContext);
  if (!api) throw new Error("useApi ต้องอยู่ใน LiffProvider");
  return api;
}

// useLiffData = ใช้กับหน้าที่ "เปิดหน้าแล้วต้องเอาข้อมูลจากเซิร์ฟเวอร์มาแสดง"
//   ลำดับ: สั่ง api ให้โหลดจาก path → api แนบ token ยิงหลังบ้าน → หลังบ้านตรวจ
//   → api เช็กผล → เก็บผลลง state (data / error) → หน้าเว็บแสดงผล
//   ไม่มีตัวนี้ = ทุกหน้าต้องเขียน useState + useEffect ซ้ำเอง
//   เช่น const { data, error, reload } = useLiffData<Quotation>("/api/liff/quotations/5")
export function useLiffData<T>(path: string) {
  const api = useApi();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  // โหลดข้อมูล: สำเร็จ → เก็บใน data / พลาด → เก็บข้อความใน error ไว้ให้หน้าแสดง
  //   หน้าเรียก reload() ซ้ำได้ เช่น กดยืนยันเสร็จ → โหลดใหม่ → หน้าเปลี่ยนเป็น "ยืนยันแล้ว"
  const reload = useCallback(() => {
    api<T>(path)
      .then((result) => setData(result))
      .catch((e: Error) => setError(e.message));
  }, [api, path]);

  // เปิดหน้า (หรือ path เปลี่ยน) → โหลดครั้งแรก
  useEffect(reload, [reload]);
  return { data, error, reload };
}

export function Center({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[60vh] flex items-center justify-center text-lg text-muted-foreground px-6 text-center">{children}</div>;
}