import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";
import { pool } from "./db";

// ใช้ pool เดียวกับ lib/db.ts → ต่อฐานข้อมูลที่เดียว ตั้งค่า SSL / จำนวนสายที่เดียว
// (Prisma 7 ต้องมี adapter เสมอ ไม่ได้อ่าน DATABASE_URL เองตอนแอปรัน
//  DATABASE_URL ใน .env ใช้แค่กับคำสั่ง npx prisma ...)
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter: new PrismaPg(pool) });

// ตอน dev ไม่ให้สร้าง client ใหม่ทุกครั้งที่แก้ไฟล์
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
