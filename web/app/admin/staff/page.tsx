// หน้าจัดการพนักงาน /admin/staff (role admin เท่านั้น)
//   ตอนนี้เป็นหน้าเปล่า ไว้เทสว่าใครเข้าได้ · ยังไม่ได้ทำตาราง / ฟอร์ม
//   ข้อมูลบัญชีจะดึงจาก GET /api/admin/staff
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin-auth";

// ส่วนที่อ่าน session ต้องอยู่ใน <Suspense> (Next 16 cacheComponents ไม่งั้นขึ้น error "uncached data")
//   ดู node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md
export default function StaffPage() {
  return (
    <Suspense>
      <StaffContent />
    </Suspense>
  );
}

async function StaffContent() {
  // ไม่ login → ไปหน้า login · staff → เด้งกลับแดชบอร์ด
  //   ต้องเช็กที่นี่ด้วย เพราะซ่อนเมนูอย่างเดียว staff ยังพิมพ์ URL เข้ามาเองได้
  const admin = await requireAdmin();
  console.log("[/admin/staff] เปิดหน้าโดย", admin?.username, admin?.role);

  return (
    <div>
      <h2 className="text-2xl font-bold font-serif">จัดการพนักงาน</h2>
      <p className="text-sm text-muted-foreground">เข้าสู่ระบบเป็น {admin?.username} ({admin?.role})</p>
    </div>
  );
}
