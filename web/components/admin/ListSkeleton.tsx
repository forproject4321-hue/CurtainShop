// โครงเทาๆ ตอนรอโหลดหน้ารายการแบบตาราง (ใบเสนอราคา, ใบประเมินราคา)
//   หน้าตาเดียวกับหน้าจริงที่ใช้ list-ui.tsx (กล่องขาว + หัวกล่อง + แถวตาราง) จะได้ไม่กระพริบเปลี่ยนรูป
//   iPad แนวนอน + คอม = แถวตาราง · มือถือ + iPad แนวตั้ง = การ์ด (ตรงกับ ListTable / MobileList)
//   วิธีใช้: loading.tsx ของหน้านั้นเขียนบรรทัดเดียว export { default } from "@/components/admin/ListSkeleton";
// จำนวนแถวโครงที่โชว์ (แค่ให้เต็มจอพอดี ไม่ต้องเท่าจำนวนจริง)
const SKELETON_ROWS = [1, 2, 3, 4, 5, 6];

// แท่งเทาหนึ่งอัน · className = ขนาด เช่น "h-4 w-24"
function Bar({ className }: { className: string }) {
  return <div className={`rounded bg-muted ${className}`} />;
}

export default function ListSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl bg-card shadow-card">
        {/* หัวการ์ด: ชื่อหน้า + แท็บกรอง + ปุ่ม */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
          <div className="space-y-2">
            <Bar className="h-6 w-32" />
            <Bar className="h-4 w-48" />
          </div>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((pill) => <div key={pill} className="h-8 w-24 rounded-full bg-muted" />)}
          </div>
          <div className="h-12 w-full rounded-xl bg-muted sm:ml-auto sm:w-52" />
        </div>

        {/* iPad แนวนอน + คอม: แถวตาราง */}
        <div className="hidden lg:block px-6 pb-6">
          <div className="border-b border-soft-line py-3">
            <Bar className="h-4 w-full max-w-3xl" />
          </div>
          {SKELETON_ROWS.map((row) => (
            <div key={row} className="flex items-center gap-6 border-b border-soft-line py-5 last:border-0">
              <Bar className="h-5 w-28" />
              <div className="flex-1 space-y-2">
                <Bar className="h-4 w-20" />
                <Bar className="h-5 w-40" />
              </div>
              <div className="h-7 w-28 rounded-full bg-muted" />
              <Bar className="hidden xl:block h-5 w-28" />
              <Bar className="hidden lg:block h-5 w-20" />
              <Bar className="h-5 w-24" />
            </div>
          ))}
        </div>

        {/* มือถือ + iPad แนวตั้ง: การ์ด */}
        <div className="lg:hidden px-4 pb-5">
          {SKELETON_ROWS.map((row) => (
            <div key={row} className="space-y-2.5 border-b border-soft-line py-4 last:border-0">
              <div className="flex justify-between">
                <Bar className="h-4 w-24" />
                <div className="h-7 w-28 rounded-full bg-muted" />
              </div>
              <Bar className="h-5 w-40" />
              <div className="flex justify-between">
                <Bar className="h-4 w-20" />
                <Bar className="h-5 w-24" />
              </div>
            </div>
          ))}
        </div>
    </div>
  );
}
