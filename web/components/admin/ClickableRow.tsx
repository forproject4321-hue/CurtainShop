"use client";
// แถวตารางที่กดตรงไหนก็ได้ = เปิดหน้ารายละเอียด (คนสูงอายุไม่ต้องเล็งกดลิงก์เล็กๆ)
//   ในแถวยังต้องมีลิงก์ปกติอย่างน้อย 1 อัน (เช่น ปุ่ม "ดู") ไว้ให้คนใช้คีย์บอร์ด Tab ไปกดได้
//   ต้องเป็น client component เพราะ <tr> ทำเป็นลิงก์ไม่ได้ ต้องใช้ onClick
//   หน้าตาแถว: เส้นแบ่งเทาอ่อน (แถวสุดท้ายไม่มี) · ชี้เมาส์ = พื้นเทาจาง · group = ให้ช่องในแถวเปลี่ยนสีตามได้ (group-hover:)
import { useRouter } from "next/navigation";

export function ClickableRow({ href, children }: {
  href: string;          // หน้าที่จะเปิด เช่น "/admin/quotations/22"
  children: React.ReactNode;
}) {
  const router = useRouter();

  function handleClick(event: React.MouseEvent<HTMLTableRowElement>) {
    // กดโดนลิงก์/ปุ่มในแถวอยู่แล้ว → ปล่อยให้ลิงก์นั้นทำงานเอง ไม่ต้องเปิดซ้ำ
    const target = event.target as HTMLElement;
    if (target.closest("a, button")) return;
    // กำลังลากคลุมข้อความ (เช่น จะก๊อปเลขที่) → ไม่เปิดหน้า
    if (window.getSelection()?.toString()) return;
    router.push(href);
  }

  return (
    <tr
      onClick={handleClick}
      className="group cursor-pointer border-b border-soft-line last:border-0 transition-colors hover:bg-row-hover"
    >
      {children}
    </tr>
  );
}
