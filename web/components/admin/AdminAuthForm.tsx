"use client";
// ฟอร์ม login แอดมิน (ไม่มีหน้าสมัคร: บัญชีแอดมินสร้างโดยทีมพัฒนาในฐานข้อมูล ดู docs/notes-admin-auth.md)

import { useState, type SubmitEvent } from "react";
import {useRouter} from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, Scissors, UserRound } from "lucide-react";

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
    // กล่องฟอร์มตรงกลางจอ บนพื้นน้ำตาลเข้ม
    <main className="fixed inset-0 z-50 flex min-h-screen items-center justify-center overflow-y-auto bg-admin-auth-background px-5 py-10">
      <section className="w-full max-w-[420px]">
        <div className="rounded-3xl border border-border bg-card p-7 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.6)] sm:p-10">
          <div className="mb-8 flex items-center justify-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <Scissors size={20} />
            </div>
            <div>
              <p className="font-serif text-base font-bold leading-tight">ร้านผ้าม่าน</p>
              <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">Admin Workspace</p>
            </div>
          </div>

          <header className="mb-7 text-center">
            <h1 className="font-serif text-2xl font-bold">เข้าสู่ระบบแอดมิน</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">กรอกชื่อผู้ใช้และรหัสผ่านเพื่อดำเนินการต่อ</p>
          </header>

          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">ชื่อผู้ใช้</span>
              <span className="relative block">
                <UserRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="กรอกชื่อผู้ใช้"
                  required
                  autoFocus
                  className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm shadow-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
              </span>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">รหัสผ่าน</span>
              <span className="relative block">
                <KeyRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="กรอกรหัสผ่าน"
                  required
                  className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-11 text-sm shadow-sm outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>

            {notice && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/25 transition hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-primary/30 disabled:translate-y-0 disabled:opacity-70"
            >
              {submitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>
        </div>

        {/* อยู่นอกกล่อง บนพื้นเข้ม → ใช้ตัวหนังสือสีขาวจาง */}
        <p className="mt-6 text-center text-xs leading-5 text-white/60">
          ลืมรหัสผ่านหรือยังไม่มีบัญชี กรุณาติดต่อเจ้าของร้าน
        </p>
      </section>
    </main>
  );
}
