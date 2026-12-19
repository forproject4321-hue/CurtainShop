import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { decrypt, SESSION_COOKIE } from '@/lib/session'
import {prisma} from '@/lib/prisma'
// บทบาท (RBAC) อ่านจากคอลัมน์ admin.role
//   admin = เจ้าของร้าน (เห็นทุกอย่าง)  staff = พนักงาน (เห็นได้หมดแต่ลบแคตตาล้อคไม่ได้ ต้องแจ้งแอดมินก่อน)

// ใช้ใน API แอดมิน: เหมือน verifySession แต่ไม่ redirect
export async function getSession() {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value
  const session = await decrypt(cookie)

  if (!session?.admin_id) {
    return null
  }

  const admin = await prisma.admin.findUnique({
    where: { admin_id: Number(session.admin_id) },
    select: { admin_id: true, role: true },
  })
  return admin
}


// ด้านล่างเป็นส่วนส่งหน้าบ้าน page 

//เช็คล็อคอินผ่านคุ้กกี้
export const verifySession = cache(async () => {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value   
  const session = await decrypt(cookie)

  if (!session?.admin_id) {
    redirect('/admin/login')
  }

  return { isAuth: true, admin_id: session.admin_id }
})

// ใช้ในหน้าที่ admin (เจ้าของร้าน) เปิดได้คนเดียว: staff เปิด → เด้งกลับแดชบอร์ด
export async function requireAdmin() {
  const admin = await currentAdmin()
  if (admin?.role !== 'admin') redirect('/admin')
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
        role: true,
      },
    })

    return user // เช่น { admin_id: 3, username: 'staff', full_name: '...', role: 'staff' } · ไม่เจอ → null
  } catch (error) {
    console.log('Failed to fetch user')
    return null
  }
})