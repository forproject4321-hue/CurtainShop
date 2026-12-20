// Cloudflare R2 (ที่เก็บไฟล์แบบ S3) เก็บไฟล์ใบสัญญา
//   อัปโหลดผ่าน key ส่วนตัว แล้วเก็บลิงก์สาธารณะ R2_PUBLIC_URL/<ชื่อไฟล์> ลงฐานข้อมูล
//   พอร์ตจาก CurtainShop-mock/lib/r2.ts (เอาเฉพาะอัปโหลด ยังไม่มีที่ไหนลบไฟล์)
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  },
});

// อัปโหลดไฟล์ แล้วคืนลิงก์สาธารณะ
//   ("contracts/q12/shop-1734700000000.pdf", ไฟล์, "application/pdf")
//     → "https://<R2_PUBLIC_URL>/contracts/q12/shop-1734700000000.pdf"
export async function uploadFile(key: string, body: Buffer, contentType: string): Promise<string> {
  await r2.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Body: body, ContentType: contentType }));
  const base = (process.env.R2_PUBLIC_URL ?? "").replace(/\/$/, ""); // ตัด / ท้ายออก กันได้ // ซ้อน
  return `${base}/${key}`;
}
