import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { STANDARD_RAIL } from "@/lib/pricing";
import { cleanRoomName} from "@/lib/room";
import { createQuotationSchema } from "@/lib/quotation-rules";
import { asObject, firstError  } from "@/lib/buyer-rules";

import { faContactId, flowAccount } from "@/lib/flowaccount";
import { buyerSnapshot, faDoc } from "@/lib/documents";
import { faQuotationBody, priceItems, type SourceRow } from "@/lib/quotation";

export async function POST(req: Request) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
   const session = await getSession();
   if (!session) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  // บล็อก 2: อ่าน body + ตรวจรูปร่างข้อมูล → 400
  const body = await req.json().catch(() => null);
  const result = createQuotationSchema.safeParse(asObject(body)) //zod ตรวจ body
  if(!result.success){
    return NextResponse.json({error: firstError(result)},{status: 400})
  }
  const input = result.data; 

  // บล็อก 3: หาใบประเมิน + ลูกค้า → 404 / 409 / 400
  const estimate = await prisma.price_estimate.findUnique({
    where: {estimate_id: input.estimate_id},
    include: {customer: true, quotation: true},
  })
        if((estimate) === null){
        return NextResponse.json({error: "ไม่พบใบประเมินราคา"}, {status: 404})
        }
        if(estimate.quotation !== null){
            return NextResponse.json({error: "ใบประเมินราคานี้ทำใบเสนอราคาไปแล้ว"}, {status: 409})
        }
        const buyer = buyerSnapshot(estimate.customer, estimate.details)
        if(!buyer.name){
            return NextResponse.json({error: "ลูกค้ายังไม่มีชื่อบนเอกสาร"}, {status: 400})
    }
  // บล็อก 4: ดึงสินค้าจากตาราง product → 400
  const productIds = input.items.map((item) => item.product_id)
  .filter((productId) => productId !== STANDARD_RAIL.product_id) //ถ้าเปนตารางมาตรฐานจะให้ผ่านไปก่อน 0 คือ รางมาตรฐาน ถ้าตกลงกับร้านได้จะมาแก้
  
  const products = await prisma.product.findMany({
    where: {product_id: 
            {
                in: productIds
            }
            },
  })
        //เอาสินค้าที่ดึงมา มา map หาด้วยไอดีสินค้า
        const productById = new Map(products.map((product) => [product.product_id, product]));
        // ทุกรายการ (ยกเว้นรางมาตรฐาน) ต้องเจอใน Map
        const missing = input.items.some((item) => item.product_id !== STANDARD_RAIL.product_id && !productById.has(item.product_id)
        );
        if (missing) {
        return NextResponse.json({ error: "ไม่พบสินค้าบางรายการ กรุณาเลือกใหม่" }, { status: 400 })
        };
  // บล็อก 5: คิดราคาด้วย priceItems → 400
  // รวมขนาดจากหน้าเว็บ + ชื่อ/ราคา/หน่วยจาก DB เป็นแถวเดียว (ราคามาจาก DB หรือ STANDARD_RAIL เท่านั้น)
  //***อาจจะต้องแก้ในอนาคต
  const rows: SourceRow[] = [];
  for (let index = 0; index < input.items.length; index++) {
    const item = input.items[index];

    // ชื่อ ราคา หน่วย: รางมาตรฐานใช้ค่าคงที่ / ตัวอื่นใช้ของ DB
    let name = STANDARD_RAIL.name;
    let basePrice = STANDARD_RAIL.base_price;
    let priceUnit = STANDARD_RAIL.price_unit;
    let productDetails = null;
    const product = productById.get(item.product_id);
    if (product !== undefined) {
      name = product.name;
      basePrice = Number(product.base_price); // Decimal → number
      priceUnit = product.price_unit;
      productDetails = product.details as Record<string, unknown> | null;
    }

    rows.push({
      id: index, // ลำดับรายการ ไว้หยิบ room_name ของแถวนี้คืนตอนบันทึก (บล็อก 6)
      product_id: item.product_id,
      width: item.width,
      height: item.height,
      quantity: item.quantity,
      name: name,
      base_price: basePrice,
      price_unit: priceUnit,
      product_details: productDetails,
      room_name: cleanRoomName(item.room_name), // ไปโชว์ในช่องรายละเอียดของใบ FA
    });
  }
  // คิดราคาทั้งใบ (สูตรเดียวกับหน้า LIFF) ข้อมูลไม่ครบ = 400 เพราะไม่เชื่อหน้าบ้าน total 
  const priced = priceItems(rows, new Map(), estimate.set_count);
  if (priced.error !== null) {
    return NextResponse.json({ error: priced.error }, { status: 400 });
  }
  // รายชื่อลูกค้าใน FA: เคยสร้างแล้วใช้ id เดิม / ยังไม่มีสร้างให้ (lib/flowaccount.ts บล็อก 5)
  //   เก็บ id ไว้ในสำเนาลูกค้า → ใบนี้และเอกสารที่ออกต่อ (ใบวางบิล / ใบกำกับภาษี) ใช้รายชื่อเดียวกัน
  const faContact = await faContactId(estimate.customer_id, buyer);
  const customer = { ...buyer, fa_contact_id: faContact };

   // บล็อก 6: บันทึก quotation + quotation_item (สร้างซ้อนกัน = Prisma ทำ transaction ให้เอง) → 201
  // แถวสินค้าที่จะบันทึก เช่น [{ product_id: 12, width: 2, height: 2.5, quantity: 1, unit_price: 500, room_name: "ห้องนอน" }]
  const itemRows = [];
  for (const item of priced.items) {
    //***รางมาตรฐานไม่มีในตาราง product → ไม่บันทึก (รอตกลงกับร้านเรื่องราง)
    if (item.product_id === STANDARD_RAIL.product_id) continue;
    itemRows.push({
      product_id: item.product_id,
      width: item.width,
      height: item.height,
      quantity: item.quantity,
      unit_price: item.unit_price, // ราคาจาก DB ไม่ใช่จากหน้าเว็บ
      room_name: cleanRoomName(input.items[item.id].room_name), // item.id = ลำดับแถวที่ตั้งไว้ในบล็อก 5
    });
  }

  const quotation = await prisma.quotation.create({
    data: {
      estimate_id: estimate.estimate_id,
      admin_id: session.admin_id,
      total_amount: priced.grandTotal,
      deposit_amount: priced.depositAmount,
      set_count: estimate.set_count,
      details: {
        project_name: input.project_name ?? null,
        want_tax_invoice: Boolean(buyer.want_tax_invoice),
        customer: customer, // เก็บชื่อ/ที่อยู่ ณ วันออกใบ ลูกค้าแก้ทีหลังใบเก่าไม่เปลี่ยน
      },
      quotation_item: { create: itemRows },
    },
  });

  // บล็อก 7: ส่งใบเสนอราคาไป FlowAccount → 502 / 201
  //   ขอ token ไม่ได้ / เน็ตหลุด = throw → ถือว่าส่งไม่สำเร็จเหมือนกัน
  let doc = null;
  try {
    const res = await flowAccount("POST", "/quotations", faQuotationBody({
      customer: customer,
      projectName: input.project_name ?? null,
      reference: `Q${quotation.quotation_id}`,
      roomCount: estimate.set_count,
      ...priced,
    }));
    doc = faDoc(res);
  } catch {
    doc = null;
  }

   // FA ไม่รับ → ลบใบที่เพิ่งบันทึก (quotation_item ลบตามเอง) ให้แอดมินกดบันทึกใหม่ได้
  if (doc === null) {
    await prisma.quotation.delete({ where: { quotation_id: quotation.quotation_id } });
    return NextResponse.json({ error: "ส่งใบเสนอราคาไป FlowAccount ไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }

  // เก็บเลขเอกสารของ FA ไว้ ใช้เปิด PDF / ออกใบวางบิล/ใบแจ้งหนี้ ต่อ
  await prisma.quotation.update({
    where: { quotation_id: quotation.quotation_id },
    data: {
      flowaccount_record_id: BigInt(doc.recordId),
      flowaccount_serial: doc.documentSerial,
    },
  });

  return NextResponse.json({ quotation: { quotation_id: quotation.quotation_id } }, { status: 201 });
 
  
}