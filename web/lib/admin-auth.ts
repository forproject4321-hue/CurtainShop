import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { decrypt, SESSION_COOKIE } from '@/lib/session'
import {prisma} from '@/lib/prisma'

export const verifySession = cache(async () => {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value   
  const session = await decrypt(cookie)

  if (!session?.admin_id) {                                   
    redirect('/admin/login')                                  
  }

  return { isAuth: true, admin_id: session.admin_id }
})

// ใช้ใน API แอดมิน: เหมือน verifySession แต่ไม่ redirect
//   API ต้องตอบ 401 (ถ้า redirect, Postman จะได้หน้า HTML ของหน้า login กลับไปแทน)
//   login อยู่ → { admin_id: 3 } · ไม่มี / ปลอม / หมดอายุ → null

// วิธีใช้ (บรรทัดแรกของ API แอดมินทุกตัว ยกเว้น login / logout):
//   const session = await getSession()
//   if (!session) return new Response(null, { status: 401 })
export async function getSession() {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value
  const session = await decrypt(cookie)

  if (!session?.admin_id) {
    return null
  }

  return { admin_id: Number(session.admin_id) }
}
// บทบาท (RBAC): owner = เจ้าของร้าน ทำได้ทุกอย่าง · staff = พนักงาน ไม่เห็นตัวเลขเงินของร้าน
//   ชั่วคราว : ตาราง admin ยังไม่มีคอลัมน์ role → กำหนดรายชื่อพนักงานไว้ตรงนี้ที่เดียว
//   TODO: ถ้าให้ทำ RBAC → เพิ่มคอลัมน์ role ในตาราง admin แล้วแก้แค่ roleOf ให้อ่านจากตาราง ที่อื่นไม่ต้องแก้
//   ถ้าไม่ทำ → ลบ STAFF_ADMIN_IDS, roleOf และบัญชี staff (admin_id 3) ทิ้ง
export type Role = 'owner' | 'staff'
const STAFF_ADMIN_IDS = [3] // 3 = บัญชีทดสอบ staff / staff1234

// 3 → 'staff' · 2 → 'owner' (ไม่อยู่ในรายชื่อพนักงาน = เจ้าของร้าน)
export function roleOf(admin_id: number): Role {
  if (STAFF_ADMIN_IDS.includes(admin_id)) return 'staff'
  return 'owner'
}

// ใช้ในหน้าที่ owner เปิดได้คนเดียว: staff เปิด → เด้งกลับแดชบอร์ด
export async function requireOwner() {
  const admin = await currentAdmin()
  if (admin?.role !== 'owner') redirect('/admin')
  return admin
}

export const currentAdmin = cache(async () => {
  const session = await verifySession()
  if (!session) return null

  try {
    const user = await prisma.admin.findUnique({        
      where: { admin_id: Number(session.admin_id) },
      select: {
        admin_id: true,
        username: true,
        full_name: true,
      },
    })

    if (!user) return null
    return { ...user, role: roleOf(user.admin_id) } // เช่น { admin_id: 3, username: 'staff', full_name: '...', role: 'staff' }
  } catch (error) {
    console.log('Failed to fetch user')
    return null
  }
})