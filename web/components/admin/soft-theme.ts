// หน้าตาแบบสบายตา (ทดลองที่หน้าใบเสนอราคาก่อน ถ้าชอบค่อยย้ายสีไป globals.css ให้ทุกหน้าใช้)
//   ใช้ร่วมกัน: app/admin/quotations/page.tsx (หน้าจริง) + loading.tsx (โครงตอนโหลด) สีจะได้ตรงกัน
//   แยกส่วนด้วยสีพื้น + เงาจางๆ แทนเส้นขอบ: พื้นเทาอุ่น → กล่องขาวดูลอยขึ้นมา
//   เส้นที่ยังต้องมี (ใต้หัวตาราง, ระหว่างแถว) ใช้เทาอ่อนมาก ไม่ใช้น้ำตาลของ --border
export const PAGE_BACKGROUND = "bg-[#f3f0eb]";
export const SOFT_LINE = "border-[#ece8e2]";
export const CARD_SHADOW = "shadow-[0_1px_3px_rgba(28,20,16,0.06),0_8px_24px_rgba(28,20,16,0.04)]";
