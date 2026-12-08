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
//ฟังชัน ถ้าเปนแอดมิน
//ฟังชัน ถ้าเปนพนักงาน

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

    return user
  } catch (error) {
    console.log('Failed to fetch user')
    return null
  }
})