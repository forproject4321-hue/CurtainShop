"use client";
// ฟอร์ม login แอดมิน (ไม่มีหน้าสมัคร: บัญชีแอดมินสร้างโดยทีมพัฒนาในฐานข้อมูล ดู docs/notes-admin-auth.md)

import { useState, type SubmitEvent } from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, LockKeyhole, Scissors, UserRound } from "lucide-react";

export function AdminAuthForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false); // กำลังรอ API (ปุ่มกดซ้ำไม่ได้)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const username = formData.get("username")?.toString().trim() ?? "";
    const password = formData.get("password")?.toString() ?? "";

    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
     
    if (response.ok) {
      router.push("/admin");
    }else{
      // ถ้า server ตอบกลับมาไม่ใช่ JSON (เช่น 500 เป็นหน้า HTML) ใช้ {} แทน จะได้ไม่พัง
      const data = await response.json().catch(() => ({}));
      setNotice(data.error ?? "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
      setSubmitting(false);
    }
  }

  return (
    // จอใหญ่: ซ้าย = รูปผ้าม่าน + ชื่อร้าน, ขวา = ฟอร์ม
    // จอเล็ก (มือถือ): ซ่อนรูป เหลือแค่ฟอร์มเต็มจอ
    <main className="fixed inset-0 z-50 grid min-h-screen grid-cols-1 overflow-y-auto bg-card lg:grid-cols-[56fr_44fr]">

      {/* บล็อก 1: รูปผ้าม่าน */}
      <section className="relative hidden overflow-hidden text-white lg:block">
        {/* รูปเก่า /login-curtain.webp ยังเก็บไว้ใน public เผื่อเปลี่ยนกลับ */}
        <Image src="/login-desk.webp" alt="" fill priority sizes="56vw" className="object-cover" />
        {/* ไล่สีเข้มด้านบนและด้านล่าง ให้ตัวหนังสือสีขาวบนรูปอ่านออก */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(20,14,8,0.4)_0%,rgba(20,14,8,0)_28%,rgba(20,14,8,0.15)_55%,rgba(20,14,8,0.88)_100%)]" />

        <div className="absolute left-12 top-11 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary">
            <Scissors size={22} />
          </div>
          <div>
            <p className="font-serif text-xl font-bold leading-tight">พีดีดีไซน์</p>
            <p className="text-sm text-white/80">ผ้าม่านและอุปกรณ์</p>
          </div>
        </div>

        <div className="absolute bottom-14 left-12 right-12">
          <div className="mb-5 h-[3px] w-11 bg-accent" />
          <h2 className="font-serif text-5xl font-bold leading-tight">ผ้าม่านที่ใช่<br />สำหรับทุกห้อง</h2>
          <p className="mt-4 max-w-[30em] text-lg text-white/85">จัดการใบเสนอราคา งานติดตั้ง และลูกค้าของร้าน ได้ในที่เดียว</p>
        </div>
      </section>

      {/* บล็อก 2: ฟอร์ม login */}
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-[440px]">
          {/* มือถือไม่มีรูป จึงแสดงชื่อร้านไว้บนฟอร์มแทน */}
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Scissors size={20} />
            </div>
            <p className="font-serif text-xl font-bold">พีดีดีไซน์</p>
          </div>

          <header className="mb-9">
            <h1 className="font-serif text-5xl font-bold leading-tight">เข้าสู่ระบบ</h1>
            <p className="mt-3 text-lg text-muted-foreground">ระบบหลังบ้านสำหรับเจ้าของร้านและพนักงาน</p>
          </header>

          <form onSubmit={handleSubmit} className="space-y-6">
            <label className="block space-y-2">
              <span className="text-base font-semibold">ชื่อผู้ใช้</span>
              <span className="relative block">
                <UserRound size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="กรอกชื่อผู้ใช้"
                  required
                  autoFocus
                  className="h-14 w-full rounded-2xl border border-border bg-card pl-12 pr-4 text-lg outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
              </span>
            </label>

            <label className="block space-y-2">
              <span className="text-base font-semibold">รหัสผ่าน</span>
              <span className="relative block">
                <LockKeyhole size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="กรอกรหัสผ่าน"
                  required
                  className="h-14 w-full rounded-2xl border border-border bg-card pl-12 pr-12 text-lg outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </span>
            </label>

            {notice && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-14 w-full rounded-2xl bg-primary px-4 text-lg font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition hover:opacity-90 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/30 disabled:opacity-70"
            >
              {submitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
            </button>
          </form>

          <p className="mt-8 border-t border-border pt-6 text-center text-base text-muted-foreground">
            ลืมรหัสผ่านหรือยังไม่มีบัญชี ติดต่อเจ้าของร้าน
          </p>
        </div>
      </section>
    </main>
  );
}
