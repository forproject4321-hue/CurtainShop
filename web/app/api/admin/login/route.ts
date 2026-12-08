// POST /api/admin/login   แอดมินเข้าสู่ระบบ
// body: { username, password } → ถูก = ตั้ง cookie session · ผิด = 401
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";


const WRONG_LOGIN = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";

export async function POST(req: Request) {
  //1: อ่านค่าจาก body 
  const body = await req.json().catch(() => ({})); //ถ้าไม่ใช่ JSON → {}
  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");
  if (!username || !password) {
    return NextResponse.json({ error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน" }, { status: 400 });
  }

  //2: หาแอดมิน แล้วเทียบรหัสกับ hash ในตาราง
  const admin = await prisma.admin.findUnique({ where: { username } });
  if (!admin) {
    return NextResponse.json({ error: WRONG_LOGIN }, { status: 401 });
  }
  const passwordMatches = await bcrypt.compare(password, admin.password_hash);
  if (!passwordMatches) {
    return NextResponse.json({ error: WRONG_LOGIN }, { status: 401 });
  }

  //3: รหัสถูก → สร้าง session (ตั้ง cookie) 
  await createSession(admin.admin_id);
  return NextResponse.json({ ok: true });
}