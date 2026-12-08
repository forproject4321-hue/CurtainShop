// หน้าแรกของแอดมินหลัง login: แดชบอร์ดภาพรวมธุรกิจ
// ยังไม่ทำ จะทำตามขอบเขตและ Use Case ภายหลัง:
//   - Use Case 14: ดูรายงานและแดชบอร์ดธุรกิจ
//   - ขอบเขต 1.3.11 (ยอดขายแยกหมวดหมู่ 1.3.11.1 / งานและช่าง 1.3.11.2)
// ตอนนี้ login เข้ามาแล้วแสดงแค่ข้อความไว้ก่อน
import { currentAdmin
 } from '@/lib/admin-auth'

export default async function AdminHome() {
  const admin = await currentAdmin()

  return (
    <div>
      <h1>ยินดีต้อนรับ {admin?.full_name}</h1>
      <p>นี่คือหน้าแดชบอร์ด</p>
    </div>
  )
}
