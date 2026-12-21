// กฎอัปโหลดไฟล์ ใช้ทั้งหน้าเว็บ (ContractCard) และ server (route ใบสัญญา)
//   ไม่ใส่ไว้ใน lib/r2.ts เพราะไฟล์นั้นมี AWS SDK + key ลับ ถ้าหน้าเว็บ import จะโหลดของพวกนั้นไปที่เครื่องลูกค้าด้วย
//   ห้ามใส่ import "server-only" ในไฟล์นี้ (หน้าเว็บต้องใช้)

// Vercel รับ request ได้ราว 4.5 MB → ตั้ง 4 MB เผื่อไว้
export const MAX_UPLOAD_MB = 4;
