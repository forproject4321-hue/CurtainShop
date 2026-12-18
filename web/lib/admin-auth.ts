import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { decrypt, SESSION_COOKIE } from '@/lib/session'
import {prisma} from '@/lib/prisma'


// ใช้ใน API แอดมิน: เหมือน verifySession แต่ไม่ redirect
//(บรรทัดแรกของ API แอดมินทุกตัว ยกเว้น login / logout):
export async function getSession() {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value
  const session = await decrypt(cookie)

  if (!session?.admin_id) {
    return null
  }

  // TODO (ยังไม่มีคอลัมน์ในตาราง admin): เช็กเหมือนใน verifySession แต่ไม่ redirect
  //   session_version ไม่ตรง → return null (API ตอบ 401)
  //   must_change_password เป็น true → return null ด้วย ยกเว้น API เปลี่ยนรหัสผ่านเอง

  return { admin_id: Number(session.admin_id) }
}
// บทบาท (RBAC): admin, staff
//   ชั่วคราว : ตาราง admin ยังไม่มีคอลัมน์ role → กำหนดรายชื่อพนักงานไว้ตรงนี้ที่เดียว
export type Role = 'owner' | 'staff'
const STAFF_ADMIN_IDS = [3] // 3 = บัญชีทดสอบ staff / staff1234

export function roleOf(admin_id: number): Role {
  if (STAFF_ADMIN_IDS.includes(admin_id)) return 'staff'
  return 'owner'
}

// page 

export const verifySession = cache(async () => {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value   
  const session = await decrypt(cookie)

  if (!session?.admin_id) {
    redirect('/admin/login')
  }

  // TODO (ยังไม่มีคอลัมน์ในตาราง admin): เช็ก 2 เรื่องนี้ตรงนี้ เพราะทุกหน้าแอดมินผ่าน verifySession
  //   (ถ้าเช็กใน currentAdmin อย่างเดียว หน้ายังเปิดได้ แค่รูปมุมขวาบนกลายเป็น "?")
  //   1. session_version: ดึงจากตาราง admin เทียบกับเลขใน JWT ไม่ตรง → redirect('/admin/login')
  //      เช่น รีเซตรหัส staff → เลขในตารางเพิ่มจาก 1 เป็น 2 → cookie เก่าที่มีเลข 1 ใช้ไม่ได้ทันที
  //   2. must_change_password: เป็น true → redirect ไปหน้าเปลี่ยนรหัส
  //      หน้าเปลี่ยนรหัสห้ามเรียกเช็กข้อนี้ ไม่งั้น redirect วนไม่จบ

  return { isAuth: true, admin_id: session.admin_id }
})

// ใช้ในหน้าที่ owner เปิดได้คนเดียว: staff เปิด → เด้งกลับแดชบอร์ด
export async function requireOwner() {
  const admin = await currentAdmin()
  if (admin?.role !== 'owner') redirect('/admin')
  return admin
}

//ใช้เอาชื่อกับ role มาใช้ในหน้า และยังไม่ login → redirect เหมือน verifySession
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