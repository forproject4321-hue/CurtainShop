import { NextRequest, NextResponse } from 'next/server'
import { decrypt,SESSION_COOKIE } from '@/lib/session'
import { cookies } from 'next/headers'

// 1. Specify protected and public routes
const publicRoutes = ['/admin/login']

export default async function proxy(req: NextRequest) {
  // 2. Check if the current route is protected or public
  const path = req.nextUrl.pathname
  const isPublicRoute = publicRoutes.includes(path)
  const isProtectedRoute = path.startsWith('/admin') && !isPublicRoute

  // 3. Decrypt the session from the cookie
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value
  const session = await decrypt(cookie)

  // 4. Redirect to /login if the user is not authenticated
  if (isProtectedRoute && !session?.admin_id) {
    return NextResponse.redirect(new URL('/admin/login', req.nextUrl))
  }

  // 5. Redirect to /admin if the user is authenticated
  if (
     isPublicRoute && session?.admin_id
  ) {
    return NextResponse.redirect(new URL('/admin', req.nextUrl))
  }

  return NextResponse.next()
}

// ให้ proxy ทำงานเฉพาะ /admin และทุกหน้าใต้ /admin (หน้าลูกค้าและ API ไม่ผ่าน proxy นี้)
export const config = {
  matcher: ['/admin/:path*'],
}
