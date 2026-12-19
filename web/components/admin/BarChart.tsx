"use client";
// กราฟแท่งชุดเดียว (แนวโน้มรายได้) ชี้ / แตะที่แท่งเพื่อดูค่า + มีตารางสำหรับอ่านค่าทั้งหมด
//   แท่งล่าสุด (ช่วงปัจจุบัน) = สีทอง · แท่งอื่น = สีทองจาง ตาจะไปที่ช่วงนี้ก่อน
//   ป้ายตัวเลขบนแท่งแสดงเฉพาะแท่งล่าสุดกับแท่งสูงสุด ที่เหลือดูจาก tooltip หรือตาราง
import { useState } from "react";
import { baht } from "@/components/admin/ui";

type Point = { key: string; label: string; full: string; value: number };

// จัดรูปแบบเงินบาทในนี้เอง (ส่งฟังก์ชันจาก Server Component มาเป็น prop ไม่ได้)
const format = (n: number) => baht(n).replace(/\.00$/, "");

export function BarChart({ data, unitLabel }: { data: Point[]; unitLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const maxIdx = data.findIndex((d) => d.value === max);
  const last = data.length - 1;

  return (
    <div>
      <div className="relative h-60 flex items-end gap-1 sm:gap-2 border-b border-soft-line pt-6" onPointerLeave={() => setHover(null)}>
        {/* เส้นกริดจาง ๆ */}
        {[0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-soft-line pointer-events-none" style={{ bottom: `${f * 100 * 0.9}%` }}>
            <span className="absolute -top-2.5 left-0 bg-card pr-1 text-xs text-muted-foreground tabular-nums">{format(max * f)}</span>
          </div>
        ))}
        {data.map((d, i) => {
          const showLabel = d.value > 0 && (i === last || i === maxIdx);
          // แท่งเข้ม = แท่งที่กำลังชี้ · ไม่ได้ชี้อะไร = แท่งล่าสุด
          const isStrong = hover === null ? i === last : hover === i;
          return (
            <button key={d.key} type="button"
              aria-label={`${d.full}: ${format(d.value)}`}
              onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              className="relative flex-1 h-[90%] flex flex-col justify-end items-center outline-none">
              {showLabel && hover !== i && (
                <span className="text-xs font-semibold tabular-nums text-foreground mb-1 whitespace-nowrap">{format(d.value)}</span>
              )}
              <span className={`w-full max-w-10 rounded-t-lg rounded-b-sm transition-colors ${isStrong ? "bg-primary" : "bg-primary/20"}`}
                style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value > 0 ? 3 : 0 }} />
              {hover === i && (
                <span className="absolute bottom-full mb-1 z-10 bg-foreground text-background rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap shadow-lg">
                  <b className="tabular-nums">{format(d.value)}</b><br />{d.full}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex gap-1 sm:gap-2 mt-2">
        {data.map((d, i) => (
          <span key={d.key} className={`flex-1 text-center text-xs truncate ${i === last ? "font-semibold text-primary" : "text-muted-foreground"}`}>
            {/* แสดงป้ายแกนเว้นระยะ ไม่ให้ชนกันเมื่อมีหลายแท่ง */}
            {data.length <= 12 || i % 2 === last % 2 ? d.label : ""}
          </span>
        ))}
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-muted-foreground">ดูเป็นตาราง</summary>
        <table className="mt-2 w-full">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">ช่วงเวลา</th><th className="py-1 font-medium text-right">{unitLabel}</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-t border-soft-line"><td className="py-1">{d.full}</td><td className="py-1 text-right tabular-nums">{format(d.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
