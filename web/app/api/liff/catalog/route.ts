// GET /api/liff/catalog   สินค้าทั้งหมดในแคตตาล็อกที่เปิดให้ลูกค้าเห็น (Use Case 2–3 หน้า /liff/catalog)
//   ตอบ { products: [{ product_id, name, base_price, price_unit, image_url, category, catalog, code, light_filter, colors, tags, pattern_type, orders }] }
//   orders = จำนวนครั้งที่สินค้าถูกใส่ในใบประเมินราคา + ใบเสนอราคา (ใช้จัด "ยอดนิยม")
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";

// ช่องใน product.details ที่หน้าแคตตาล็อกใช้ (ไม่มี = ช่องนั้นว่าง)
type ProductDetails = {
  code?: string;
  light_filter?: string;
  pattern_type?: string;
  colors?: unknown[];
  tags?: unknown[];
};

export async function GET(req: Request) {
  // บล็อก 1: ต้อง login LINE → 401
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  try {
    // บล็อก 2: สินค้าในแคตตาล็อกที่เปิดอยู่ + ชื่อแคตตาล็อก/หมวด + นับว่าถูกสั่งกี่ครั้ง
    const rows = await prisma.product.findMany({
      where: { catalog: { is_visible: true } },
      orderBy: { product_id: "asc" },
      select: {
        product_id: true,
        name: true,
        base_price: true,
        price_unit: true,
        image_url: true,
        description: true,
        details: true,
        catalog: { select: { name: true, category: { select: { name: true } } } },
        _count: { select: { price_estimate_item: true, quotation_item: true } },
      },
    });

    // บล็อก 3: แปลงให้แบน หน้าตาเดียวกับที่หน้าเว็บใช้
    //   { catalog: { name: "ผ้าม่านเด็ก", category: { name: "ผ้าม่าน" } } } → { catalog: "ผ้าม่านเด็ก", category: "ผ้าม่าน" }
    const products = [];
    for (const row of rows) {
      const details = (row.details ?? {}) as ProductDetails;

      // รหัสสินค้า: อยู่ใน details / แถวเก่าบางแถวเก็บใน description
      let code = details.code ?? null;
      if (code === null && typeof row.description === "object" && row.description !== null && !Array.isArray(row.description)) {
        code = (row.description as { code?: string }).code ?? null;
      }

      products.push({
        product_id: row.product_id,
        name: row.name,
        base_price: Number(row.base_price), // Decimal → number
        price_unit: row.price_unit,
        image_url: row.image_url,
        category: row.catalog.category.name,
        catalog: row.catalog.name,
        code: code,
        light_filter: details.light_filter ?? null,
        pattern_type: details.pattern_type ?? null,
        colors: details.colors ?? [],
        tags: details.tags ?? [],
        orders: row._count.price_estimate_item + row._count.quotation_item,
      });
    }

    return NextResponse.json({ products });
  } catch (e) {
    // error ไม่คาดคิด (DB ล่ม) → 500
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
