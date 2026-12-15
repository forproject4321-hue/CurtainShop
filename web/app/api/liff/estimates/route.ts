// POST /api/liff/estimates   ลูกค้าส่งใบประเมินราคา (Use Case 4-5) -> แอดมินเห็นในหน้าใบประเมินราคา
// body: { items: [{ product_id, width, height, quantity, room_name?, rail_id? }], set_count?, method?, billing }
//   rail_id = รางพิเศษของผ้าม่าน (ต้องเป็นสินค้าที่ติด tag "ราง") / ไม่ส่ง = รางมาตรฐาน
//   rail_qty = จำนวนราง (ลูกค้ากรอกเอง เฉพาะรางที่ขายเป็นชุด) / ไม่ส่ง = จำนวนบานเดียวกับผ้าม่าน
//     ผ้าม่านทุกรายการ server เพิ่มแถวรางให้เอง ต่อท้ายผ้าม่าน (ขนาด/จำนวน/ห้องเดียวกัน)
//   room_name = ห้องที่ติดตั้ง ไม่บังคับ (ไม่ส่ง / ว่าง = ไม่ระบุห้อง เก็บเป็น null) เป็นแค่ป้ายกำกับ ไม่มีผลกับราคา
//   ราคาต่อหน่วยดึงจากตาราง product เสมอ ไม่รับราคาจากหน้าเว็บ (คำนวณด้วย priceItems เดียวกับใบเสนอราคา)
//   billing = ข้อมูลลูกค้าบนเอกสาร (บุคคลธรรมดา / นิติบุคคล) เก็บใน price_estimate.details.billing
//     ไม่แก้ข้อมูลของฉัน (ตาราง customer) แอดมินทำใบเสนอราคาเมื่อไร ระบบคัดลอกไป quotation.details.customer
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentCustomer, unauthorized } from "@/lib/liff-auth";
import { findStandardRail, priceItems, type SourceRow } from "@/lib/quotation";
import { isAreaUnit, isRailProduct } from "@/lib/pricing";
import { parseEstimateBuyer } from "@/lib/buyer";
import { MAX_ROOM_NAME, MAX_ROOMS, cleanRoomName } from "@/lib/room";

// สินค้า 1 ตัวจากตาราง product (เฉพาะช่องที่ใช้คิดราคา)
type ProductRow = {
  product_id: number;
  name: string;
  base_price: number;                              // ราคาต่อหน่วย (บาท)
  price_unit: string;                              // หน่วย เช่น "หลา" "เมตร" "ชุด"
  product_details: Record<string, unknown> | null; // product.details เช่น { tags: ["ราง"] }
};

export async function POST(req: Request) {
  const c = await currentCustomer(req);
  if (!c) return unauthorized();

  const body = await req.json().catch(() => ({}));
  const input: { product_id: number; width?: number | null; height?: number | null; quantity?: number; room_name?: unknown; rail_id?: number | null; rail_qty?: number | null }[] = Array.isArray(body.items) ? body.items : [];
  if (!input.length) return NextResponse.json({ error: "กรุณาเลือกสินค้าอย่างน้อย 1 รายการ" }, { status: 400 });
  // ชื่อห้อง: ทำให้สะอาดก่อน (ตัดช่องว่าง / ว่าง = null) แล้วตรวจความยาวไม่เกินขนาดคอลัมน์
  //   หน้าเว็บจำกัดความยาวไว้แล้ว ตรวจซ้ำกันคนยิง API ตรง
  const roomNames = input.map((i) => cleanRoomName(i.room_name));
  if (roomNames.some((r) => r !== null && r.length > MAX_ROOM_NAME)) {
    return NextResponse.json({ error: `ชื่อห้องต้องยาวไม่เกิน ${MAX_ROOM_NAME} ตัวอักษร` }, { status: 400 });
  }
  // จำนวนห้อง: ไม่ส่งมา = 1 ห้อง / ส่งมาต้องเป็นจำนวนเต็ม 1–MAX_ROOMS (ค่าเดียวกับหน้าสรุปราคา)
  const roomCount = body.set_count == null ? 1 : Number(body.set_count);
  if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > MAX_ROOMS) {
    return NextResponse.json({ error: `จำนวนห้องต้องเป็นเลข 1–${MAX_ROOMS}` }, { status: 400 });
  }
  // รหัสสินค้าต้องเป็นจำนวนเต็มบวก ("12" หรือ 12 ✓ · "abc", 1.5, null ✗)
  //   ไม่ตรวจตรงนี้ ฐานข้อมูลจะ error ตอน query แล้วตอบ 500 แทนที่จะบอกลูกค้าว่าข้อมูลผิด
  const badProductId = input.some((item) => !Number.isSafeInteger(Number(item.product_id)) || Number(item.product_id) < 1);
  if (badProductId) {
    return NextResponse.json({ error: "ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่" }, { status: 400 });
  }
  // รหัสรางพิเศษ (ถ้าส่งมา) ต้องเป็นจำนวนเต็มบวกเหมือนกัน
  const badRailId = input.some((item) => item.rail_id != null && (!Number.isSafeInteger(Number(item.rail_id)) || Number(item.rail_id) < 1));
  if (badRailId) {
    return NextResponse.json({ error: "รางที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่" }, { status: 400 });
  }
  const method = body.method === "ai" ? "ai" : "manual";

  const buyer = parseEstimateBuyer(body.billing);
  if (buyer.error) return NextResponse.json({ error: buyer.error }, { status: 400 });

  try {
    // รหัสสินค้าที่ต้องดึง: สินค้าทุกรายการ + รางพิเศษ (ไม่มีราง = 0 ไม่เจออะไร)
    const productIds = [...input.map((i) => Number(i.product_id)), ...input.map((i) => Number(i.rail_id ?? 0))];
    const products = await prisma.product.findMany({
      where: { product_id: { in: productIds } },
      select: { product_id: true, name: true, base_price: true, price_unit: true, details: true },
    });
    // แปลงเป็นรูปเดียวกับ SourceRow: base_price (Decimal) → number / details → product_details
    const byId = new Map<number, ProductRow>();
    for (const product of products) {
      byId.set(product.product_id, {
        product_id: product.product_id,
        name: product.name,
        base_price: Number(product.base_price),
        price_unit: product.price_unit,
        product_details: product.details as Record<string, unknown> | null,
      });
    }
    const missing = input.filter((i) => !byId.has(Number(i.product_id)));
    if (missing.length) return NextResponse.json({ error: "ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่" }, { status: 400 });
    // rail_id ต้องเป็นสินค้าที่มีอยู่ และติด tag "ราง" (กันส่ง id ผ้าม่านมาเป็นราง)
    const badRail = input.some((i) => i.rail_id != null && !isRailProduct(byId.get(Number(i.rail_id))?.product_details?.tags));
    if (badRail) return NextResponse.json({ error: "รางที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่" }, { status: 400 });
    // รางส่งมาเป็นรายการเดี่ยวไม่ได้ (ผ้าม่านได้รางของตัวเองอยู่แล้ว ใส่แยก = คิดค่ารางซ้ำ)
    //   หน้าเว็บซ่อนปุ่มใส่ตะกร้าของรางไว้แล้ว ตรวจซ้ำกันคนยิง API ตรง / ตะกร้าเก่าที่ใส่รางไว้ก่อนแก้
    const standaloneRail = input.some((i) => isRailProduct(byId.get(Number(i.product_id))?.product_details?.tags));
    if (standaloneRail) {
      return NextResponse.json({ error: "รางเลือกได้ตอนกรอกขนาดผ้าม่าน กรุณาลบรางที่ใส่แยกออกจากใบสรุปราคา" }, { status: 400 });
    }

    // รางมาตรฐาน (lib/quotation.ts) · หาไม่เจอ = แอดมินเผลอลบ/ซ่อน → 400 กันใบที่ไม่มีค่ารางหลุดเข้าระบบ
    const standardRail = await findStandardRail();
    const hasCurtain = input.some((i) => isAreaUnit(byId.get(Number(i.product_id))?.price_unit));
    if (hasCurtain && standardRail === null) {
      return NextResponse.json({ error: "ไม่พบรางมาตรฐาน กรุณาติดต่อร้าน" }, { status: 400 });
    }

    // สร้างแถวที่จะคิดราคา: สินค้าที่ลูกค้าส่งมา + แถวรางต่อท้ายผ้าม่านแต่ละรายการ
    //   rowRooms[แถว] = ชื่อห้องของแถวนั้น (แถวรางใช้ห้องเดียวกับผ้าม่าน)
    const rows: SourceRow[] = [];
    const rowRooms: (string | null)[] = [];
    for (let idx = 0; idx < input.length; idx++) {
      const item = input[idx];
      const product = byId.get(Number(item.product_id));
      if (product === undefined) continue; // ตรวจ missing ไปแล้วข้างบน ไม่เกิดจริง (บอก TypeScript ว่ามีค่า)
      rows.push({
        ...product, id: rows.length,
        width: item.width ?? null, height: item.height ?? null, quantity: Number(item.quantity ?? 1),
      });
      rowRooms.push(roomNames[idx]);

      if (!isAreaUnit(product.price_unit) || standardRail === null) continue; // รางมีเฉพาะผ้าม่าน (null เช็กไปแล้วข้างบน)
      let rail: ProductRow = standardRail;
      // จำนวนราง: รางพิเศษที่ส่งจำนวนมา = ใช้ตามนั้น / อื่นๆ = จำนวนบานเดียวกับผ้าม่าน
      //   ตรวจ 1–MAX_QTY ใน priceItems เหมือนจำนวนของทุกแถว (ส่ง 0 / 1.5 / "abc" มา = error)
      let railQuantity = Number(item.quantity ?? 1);
      if (item.rail_id != null) {
        const specialRail = byId.get(Number(item.rail_id));
        if (specialRail !== undefined) rail = specialRail; // ตรวจ badRail ไปแล้วข้างบน ต้องเจอเสมอ
        if (item.rail_qty != null) {
          railQuantity = Number(item.rail_qty);
        }
      }
      rows.push({
        ...rail, id: rows.length,
        width: item.width ?? null, height: null, quantity: railQuantity,
      });
      rowRooms.push(roomNames[idx]);
    }

    // ใช้สูตรเดียวกับใบเสนอราคา: เช็กกว้าง/สูง/จำนวน แล้วคิดยอดรวม VAT
    const priced = priceItems(rows, new Map(), roomCount);
    if (priced.error !== null) return NextResponse.json({ error: priced.error }, { status: 400 });

    // บันทึก 2 ตารางพร้อมกัน: ใบประเมิน + รายการ ถ้าพังกลางทาง Prisma ย้อนกลับให้ทั้งหมด (ไม่เหลือใบที่ไม่มีรายการ)
    const estimate = await prisma.$transaction(async (tx) => {
      const created = await tx.price_estimate.create({
        data: {
          customer_id: c.customer_id,
          method: method,
          total_price: priced.grandTotal,
          set_count: roomCount,
          details: { billing: buyer.values },
        },
      });

      // แถวที่จะบันทึกลง price_estimate_item
      const itemRows = [];
      for (const i of priced.items) {
        // รางมาตรฐานเป็นสินค้าจริงแล้ว → บันทึกเป็นแถวเหมือนรางพิเศษ (แอดมินเห็นในใบประเมิน)
        // width / height ในตารางห้ามว่าง: อุปกรณ์ (ชุด/ชิ้น) เก็บเป็น 0
        // i.id = ลำดับใน rows (ตั้งไว้ตอนสร้าง rows) จึงหยิบชื่อห้องของแถวเดียวกันได้
        itemRows.push({
          estimate_id: created.estimate_id,
          product_id: i.product_id,
          width: i.width ?? 0,
          height: i.height ?? 0,
          quantity: i.windows,
          room_name: rowRooms[i.id],
        });
      }
      // createMany บันทึกตามลำดับใน array → item_id เรียงเหมือนเดิม (หน้าแอดมินดูรางพิเศษจาก "แถวถัดไป")
      await tx.price_estimate_item.createMany({ data: itemRows });
      return created;
    });
    return NextResponse.json({ estimate }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
