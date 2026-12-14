// GET /api/admin/flowaccount/{docType}/{id}/link  ปุ่ม "ดู" ในหน้าแอดมิน (id = recordId ของ FA)
//   ขอลิงก์แชร์จาก FA ใหม่ทุกครั้ง (ไม่เก็บลิงก์ใน DB) แล้วพาไปหน้านั้น
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { isDocType, shareLink } from "@/lib/flowaccount";

type Params = { params: Promise<{ docType: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login แอดมินก่อน 
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  // บล็อก 2: ชนิดเอกสารต้องเป็น 1 ใน DOC_TYPES เช่น "quotations" → 404
  const { docType, id } = await params;
  if (!isDocType(docType)) {
    return NextResponse.json({ error: "ไม่รู้จักประเภทเอกสาร" }, { status: 404 });
  }

  // บล็อก 3: ขอลิงก์จาก FA → 502 / พาไปหน้าเอกสาร
  //   ขอ token ไม่ได้ / เน็ตหลุด = throw → ถือว่าเปิดไม่ได้
  let link: string | null = null;
  try {
    link = await shareLink(docType, Number(id));
  } catch {
    link = null;
  }
  if (link === null) {
    return NextResponse.json({ error: "เปิดเอกสารใน FlowAccount ไม่ได้ กรุณาลองใหม่" }, { status: 502 });
  }
  return NextResponse.redirect(link);
}
