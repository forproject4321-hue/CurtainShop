// ชิ้นส่วนหน้ารายละเอียดเอกสาร ใช้ร่วมกัน 2 หน้า: รายละเอียดใบเสนอราคา + รายละเอียดใบประเมินราคา
//   ตารางรายการสินค้า / การ์ดลูกค้า / การ์ดสรุปยอดเงิน
//   แก้หน้าตาที่นี่ที่เดียว ทั้ง 2 หน้าเปลี่ยนตาม
import { MapPin, Phone } from "lucide-react";
import { isAreaUnit, lineArea, lineTotal } from "@/lib/pricing";
import { splitVat } from "@/lib/documents";
import { baht, Card, Table } from "@/components/admin/ui";

// ============================================================
// บล็อก 1: ตารางรายการสินค้า
// ============================================================
// 1 แถวในตาราง (แปลง Decimal → number มาแล้ว)
export type ItemRow = {
  id: number;               // quotation_item_id / item_id ใช้เป็น key
  name: string;             // ชื่อสินค้า
  price_unit: string;       // หน่วยราคา เช่น หลา, ตร.ม., เมตร, ชุด
  width: number | null;     // กว้าง (ม.) ไม่มี = null
  height: number | null;    // สูง (ม.) ไม่มี = null
  quantity: number;         // จำนวนหน้าต่าง / ชิ้น
  unit_price: number;       // ราคาต่อหน่วย
  room_name: string | null; // ห้องที่ติด ไม่ระบุ = null
};

export function ItemTable({ items }: { items: ItemRow[] }) {
  return (
    <Table size="lg" headers={["สินค้า", "ขนาด (กว้าง × สูง)", "จำนวน", "ราคา/หน่วย", "รวม"]}>
      {items.map((item) => {
        const isCurtain = isAreaUnit(item.price_unit);                // ผ้าม่าน (ตร.ม. / หลา)
        const billed = lineArea(item, item.price_unit) ?? item.quantity; // จำนวนที่คิดเงิน เช่น 3.00 ตร.ม. / 2.00 เมตร / ชุด = จำนวนชิ้น
        return (
          <tr key={item.id}>
            <td>
              <span className="font-medium">{item.name}</span>
              {/* ห้องที่ติด (ช่องรายละเอียดเหมือนใบ FA) ไม่ระบุห้อง = ไม่โชว์ */}
              {item.room_name && <span className="block text-sm text-muted-foreground">{item.room_name}</span>}
            </td>
            <td>{item.width !== null && item.height !== null ? `${item.width} × ${item.height} ม.` : "-"}</td>
            <td>
              {isCurtain ? (
                <>
                  {item.quantity} หน้าต่าง
                  <span className="block text-sm text-muted-foreground">{billed.toFixed(2)} {item.price_unit}</span>
                </>
              ) : `${billed} ${item.price_unit}`}
            </td>
            <td className="font-mono whitespace-nowrap">{baht(item.unit_price)}<span className="text-sm text-muted-foreground"> / {item.price_unit}</span></td>
            <td className="font-mono font-semibold whitespace-nowrap">{baht(lineTotal(item, item.price_unit))}</td>
          </tr>
        );
      })}
    </Table>
  );
}

// ============================================================
// บล็อก 2: การ์ดลูกค้า (ไม่มีข้อมูลช่องไหน = ไม่โชว์บรรทัดนั้น)
// ============================================================
export function CustomerCard({ name, lineName, phone, address, taxId, projectName }: {
  name: string;                 // ชื่อลูกค้า / บริษัท
  lineName?: string;            // ชื่อ LINE (ใบประเมินมี ใบเสนอราคาไม่มี)
  phone?: string | null;        // เบอร์โทร กดโทรได้
  address?: string | null;      // ที่อยู่
  taxId?: string | null;        // เลขผู้เสียภาษี
  projectName?: string | null;  // ชื่องาน (ใบเสนอราคา)
}) {
  return (
    <Card title="ลูกค้า" size="lg">
      <div className="px-5 pb-5 space-y-2 text-base">
        <p className="text-xl font-semibold">{name}</p>
        {lineName && <p className="text-muted-foreground">LINE: <span className="text-foreground">{lineName}</span></p>}
        {phone && (
          <a href={`tel:${phone}`} className="flex items-center gap-2 text-primary font-medium hover:underline">
            <Phone size={17} /> {phone}
          </a>
        )}
        {address && <p className="flex items-start gap-2"><MapPin size={17} className="text-muted-foreground mt-1 shrink-0" /> {address}</p>}
        {taxId && <p>เลขผู้เสียภาษี <span className="font-mono">{taxId}</span></p>}
        {projectName && <p className="text-muted-foreground">ชื่องาน: {projectName}</p>}
      </div>
    </Card>
  );
}

// ============================================================
// บล็อก 3: การ์ดสรุปยอดเงิน (ราคาร้านรวม VAT แล้ว → แยก VAT ออกมาโชว์)
//   ไม่ส่ง perSet = ไม่โชว์รวมต่อ 1 ชุด / ไม่ส่ง deposit = ไม่โชว์มัดจำ-คงเหลือ (ใบประเมิน)
// ============================================================
export function SummaryCard({ title, total, sets, perSet, deposit }: {
  title: string;     // หัวการ์ด เช่น "สรุปยอดเงิน" / "ราคาประเมิน"
  total: number;     // ยอดรวมทั้งสิ้น (รวม VAT)
  sets: number;      // ติดเหมือนกันกี่ชุด
  perSet?: number;   // รวมต่อ 1 ชุด
  deposit?: number;  // มัดจำ
}) {
  const { beforeVat, vat } = splitVat(total);
  return (
    <Card title={title} size="lg">
      <div className="px-5 pb-5 space-y-2 text-base">
        {sets > 1 && perSet !== undefined && <SummaryRow label="รวมต่อ 1 ชุด" value={baht(perSet)} />}
        {sets > 1 && <SummaryRow label="ติดเหมือนกัน" value={`× ${sets} ชุด`} />}
        <SummaryRow label="มูลค่าสินค้า (ก่อน VAT 7%)" value={baht(beforeVat)} />
        <SummaryRow label="ภาษีมูลค่าเพิ่ม (VAT 7%)" value={baht(vat)} />
        <div className="flex justify-between items-baseline border-t-2 border-border pt-3 mt-1">
          <span className="text-lg font-semibold">รวมทั้งสิ้น (รวม VAT)</span>
          <span className="text-2xl font-bold font-mono text-primary">{baht(total)}</span>
        </div>
        {deposit !== undefined && <SummaryRow label="มัดจำ (ชำระก่อน)" value={baht(deposit)} />}
        {deposit !== undefined && <SummaryRow label="คงเหลือ (ชำระหลังติดตั้ง)" value={baht(total - deposit)} />}
      </div>
    </Card>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
