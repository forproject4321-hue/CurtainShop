# โน้ต: การต่อฐานข้อมูล (pg pool + Prisma)

อัปเดต 8 ธ.ค. 2569 · โค้ด: `web/lib/db.ts` (pool) · `web/lib/prisma.ts` (Prisma)

## ภาพรวม

```
route.ts (SQL ตรง) ──┐
                     ├──► pool (pg, สูงสุด 3 สาย) ──► Supabase (PostgreSQL)
Prisma (แดชบอร์ด) ───┘  ↑ ผ่าน PrismaPg
```

## แต่ละชิ้นคืออะไร

```ts
new PrismaClient({ adapter: new PrismaPg(pool) });
//                          ^^^^^^^^^^^^^^^^^^  ตัวแปลง: ให้ Prisma คุยผ่าน pg
//                                   ^^^^       pool จาก lib/db.ts (สายต่อ Supabase)
```

| ชิ้น | หน้าที่ | เทียบสไลด์อาจารย์ |
|---|---|---|
| `pool` (`lib/db.ts`) | เปิดสายต่อฐานข้อมูลจริง | `dbmy.js` ที่ใช้ `mysql.createConnection` (Day 3 หน้า 15) |
| `PrismaPg` | ตัวแปลงให้ Prisma ใช้ `pg` ได้ | ไม่มีในสไลด์ |
| `PrismaClient` | ORM เขียน `prisma.invoice.count(...)` แทน SQL | "ORM Tool (Prisma)" (Day 3 หน้า 47) |

## ทำไมต้องมี adapter

- Prisma 7 (โปรเจกต์ใช้ `^7.10.1`) **ไม่ต่อฐานข้อมูลเอง** ต้องส่ง "ตัวต่อ" ให้ → Postgres ใช้ `pg` ผ่าน `PrismaPg`
- `DATABASE_URL` ใน `.env` ใช้แค่กับคำสั่ง `npx prisma ...` (migrate / generate)

## ทำไมใช้ pool เดียวกัน ไม่สร้างใหม่

- โปรเจกต์มี 2 แบบ: SQL ตรง (`pool.query` ใน `route.ts` เดิม) และ Prisma (แดชบอร์ด)
- แยก pool = ตั้งค่า 2 ที่ + จำนวนสายเป็น 2 เท่า
- ใช้ pool เดียว:
  - ตั้ง SSL ที่เดียว (`ssl: { rejectUnauthorized: false }` เพราะ Supabase บังคับ SSL)
  - คุมสายรวมไว้ `max: 3` ไม่เกินโควตาของ Supabase

## ถ้าอาจารย์ถาม → ตอบ

> Prisma 7 ต้องใช้ driver adapter ผมเลยส่ง pool ของ pg ตัวเดียวกับที่ใช้ query SQL อยู่แล้ว ทั้งระบบต่อฐานข้อมูลที่เดียว ตั้งค่าที่เดียว
