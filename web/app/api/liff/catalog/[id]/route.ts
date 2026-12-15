// GET /api/liff/catalog/{product_id}   รายละเอียดสินค้า 1 ชิ้น (หน้า /liff/catalog/{id})
//   เฉพาะสินค้าในแคตตาล็อกที่เปิดให้ลูกค้าเห็น / description เก่าบางแถวเป็น JSON ไม่ใช่ข้อความ = ส่ง null
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  // บล็อก 2: id ต้องเป็นตัวเลข → 404
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });

  try {
    // บล็อก 3: หาสินค้า (แคตตาล็อกถูกปิด = ไม่เจอ) → 404
    const row = await prisma.product.findFirst({
      where: { product_id: Number(id), catalog: { is_visible: true } },
      select: {
        product_id: true,
        name: true,
        base_price: true,
        price_unit: true,
        image_url: true,
        description: true,
        details: true,
        catalog: { select: { name: true, category: { select: { name: true } } } },
      },
    });
    if (!row) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });

    // บล็อก 4: แปลงให้แบน หน้าตาเดียวกับที่หน้าเว็บใช้ → 200
    //   description เป็นข้อความ = ส่งไป / เป็น JSON (แถวเก่า) = null
    let description: string | null = null;
    if (typeof row.description === "string") {
      description = row.description;
    }
    const product = {
      product_id: row.product_id,
      name: row.name,
      base_price: Number(row.base_price), // Decimal → number
      price_unit: row.price_unit,
      image_url: row.image_url,
      description: description,
      category: row.catalog.category.name,
      catalog: row.catalog.name,
      details: row.details ?? {},
    };
    return NextResponse.json({ product });
  } catch (e) {
    // error ไม่คาดคิด (DB ล่ม) → 500
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
