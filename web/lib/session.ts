import 'server-only'
import { SignJWT, jwtVerify } from 'jose'  
import {cookies } from 'next/headers'

// แยกจากฝั่งลูกค้า (ลูกค้า login ด้วย LINE token ไม่ใช้ cookie นี้)
export const SESSION_COOKIE = 'admin_session'

// TODO (ยังไม่มีคอลัมน์ session_version ในตาราง admin): เพิ่มช่อง session_version: number
//   แล้วตอน login ส่งเลขจากตาราง admin เข้า createSession ด้วย verifySession จะได้มีเลขไว้เทียบ
type SessionPayload = {
  admin_id: number
  expiresAt: string
}
const secretKey = process.env.SESSION_SECRET
const encodedKey = new TextEncoder().encode(secretKey)

export async function encrypt(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(encodedKey)
}

export async function decrypt(session: string | undefined = '') {
  try {
    const { payload } = await jwtVerify(session, encodedKey, {
      algorithms: ['HS256'],
    })
    return payload
  } catch (error) {
    console.log('Failed to verify session')
  }
}

export async function createSession(admin_id: number) {
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const session = await encrypt({ admin_id, expiresAt: expiresAt.toISOString() })
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production', //เพราะ local เปน http เดี๋ยวจะไม่ตั้ง cookie ให้
    expires: expiresAt,
    sameSite: 'lax',
    path: '/',
  })
}

export async function updateSession() {
  const session = (await cookies()).get(SESSION_COOKIE)?.value
  const payload = await decrypt(session)
  if (!session || !payload) {
    return null
  }
  const expires = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    expires: expires,
    sameSite: 'lax',
    path: '/',
  })
}

export async function deleteSession() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}