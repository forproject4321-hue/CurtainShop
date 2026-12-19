"use client";
// ข้อมูลลูกค้าบนเอกสาร (หน้าแก้ไขใบเสนอราคา) แบบจอกว้างของแอดมิน
//   หน้าตาตาม design-mockups/quotation-new-v2 การ์ด "ข้อมูลลูกค้า" · ลำดับช่องเหมือนฟอร์มลูกค้าใน LIFF
//   กฎตรวจ / การล้างช่อง / การสลับประเภท ใช้ตัวเดียวกับฟอร์มลูกค้าใน LIFF (components/liff/BuyerInfo.tsx)
import { HEAD_OFFICE } from "@/lib/buyer-rules";
import { switchBuyerGroup, type EstimateBuyer } from "@/components/liff/BuyerInfo";

// ช่องกรอกแบบเดียวกับการ์ดสินค้าใน QuotationForm
const INPUT = "w-full h-12 border border-border rounded-xl px-3 text-lg bg-white transition focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10";
const INPUT_ERROR = "!border-red-500 bg-red-50";

type Props = {
  value: EstimateBuyer;                   // ข้อมูลในฟอร์มตอนนี้
  onChange: (buyer: EstimateBuyer) => void;
  errors: Record<string, string>;         // จาก estimateBuyerErrors เช่น { phone: "เบอร์มือถือต้องเป็น..." }
};

export function BuyerFields({ value: buyer, onChange, errors }: Props) {
  const company = buyer.contact_group === "company";
  const headOffice = buyer.branch === HEAD_OFFICE;

  // แก้ช่องข้อความ 1 ช่อง เช่น set("phone", "0812345678")
  function set(key: Exclude<keyof EstimateBuyer, "contact_group" | "want_tax_invoice">, text: string) {
    onChange({ ...buyer, [key]: text });
  }

  return (
    <div className="space-y-4">
      {/* เรียงช่องตามฟอร์มลูกค้าใน LIFF: ประเภท → ชื่อ → ผู้ติดต่อ → สาขา → เบอร์ → ที่อยู่ → อีเมล → รหัสไปรษณีย์ → ใบกำกับภาษี */}
      {/* แถว 1: ประเภทผู้ซื้อ */}
      <div>
        <p className="text-base font-medium mb-1">ประเภท</p>
        <Segmented
          options={[{ key: "person", label: "บุคคลธรรมดา" }, { key: "company", label: "นิติบุคคล" }]}
          selected={buyer.contact_group}
          onSelect={(key) => onChange(switchBuyerGroup(buyer, key as EstimateBuyer["contact_group"]))}
        />
      </div>

      {/* แถว 2: ชื่อ (+ ผู้ติดต่อ ถ้านิติบุคคล) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={company ? "ชื่อธุรกิจ" : "ชื่อ-นามสกุล"} error={errors.name}>
          <input className={inputClass(errors.name)} value={buyer.name} onChange={(e) => set("name", e.target.value)}
            placeholder={company ? "เช่น บริษัท ตัวอย่าง จำกัด" : undefined} />
        </Field>
        {company && (
          <Field label="ชื่อผู้ติดต่อ" error={errors.contact_person}>
            <input className={inputClass(errors.contact_person)} value={buyer.contact_person} onChange={(e) => set("contact_person", e.target.value)} />
          </Field>
        )}
      </div>

      {/* แถว 3 (นิติบุคคล): สำนักงานใหญ่ / สาขา → เลือกสาขาแล้วกรอกรหัส 5 หลัก + ชื่อสาขาในแถวเดียวกัน */}
      {company && (
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <p className="text-base font-medium mb-1">สำนักงาน / สาขา</p>
            <Segmented
              subtle
              options={[{ key: "hq", label: "สำนักงานใหญ่" }, { key: "branch", label: "สาขา" }]}
              selected={headOffice ? "hq" : "branch"}
              onSelect={(key) => {
                if (key === "hq") onChange({ ...buyer, branch: HEAD_OFFICE, branch_name: "" });
                else if (headOffice) onChange({ ...buyer, branch: "" });
              }}
            />
          </div>
          {!headOffice && (
            <>
              <Field label="รหัสสาขา" error={errors.branch} span="w-32">
                <input className={`${inputClass(errors.branch)} tabular-nums`} inputMode="numeric" maxLength={5} value={buyer.branch}
                  onChange={(e) => set("branch", e.target.value)} placeholder="00001" />
              </Field>
              <Field label="ชื่อสาขา" error={errors.branch_name} span="w-full sm:w-64">
                <input className={inputClass(errors.branch_name)} value={buyer.branch_name} onChange={(e) => set("branch_name", e.target.value)} placeholder="เช่น บางนา" />
              </Field>
            </>
          )}
        </div>
      )}

      {/* แถว 4: เบอร์ + ที่อยู่ */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Field label="เบอร์มือถือ" error={errors.phone}>
          <input className={`${inputClass(errors.phone)} tabular-nums`} type="tel" inputMode="tel" value={buyer.phone}
            onChange={(e) => set("phone", e.target.value)} placeholder="0812345678" />
        </Field>
        <Field label="ที่อยู่" error={errors.address} span="sm:col-span-3">
          <input className={inputClass(errors.address)} value={buyer.address} onChange={(e) => set("address", e.target.value)} />
        </Field>
      </div>

      {/* แถว 5: อีเมล + รหัสไปรษณีย์ (ไม่บังคับทั้งคู่) */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Field label="อีเมล (ไม่บังคับ)" error={errors.email} span="sm:col-span-2">
          <input className={inputClass(errors.email)} type="email" inputMode="email" value={buyer.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="รหัสไปรษณีย์ (ไม่บังคับ)" error={errors.zip_code}>
          <input className={`${inputClass(errors.zip_code)} tabular-nums`} inputMode="numeric" maxLength={5} value={buyer.zip_code}
            onChange={(e) => set("zip_code", e.target.value)} />
        </Field>
      </div>

      {/* แถว 6: ขอใบกำกับภาษี → ติ๊กแล้วจึงกรอกเลขผู้เสียภาษี */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-muted/50 px-4 py-3">
        <label className="flex items-center gap-2 text-base font-medium cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-[var(--primary)]" checked={buyer.want_tax_invoice}
            onChange={(e) => onChange({ ...buyer, want_tax_invoice: e.target.checked })} />
          ขอใบกำกับภาษี
        </label>
        {buyer.want_tax_invoice && (
          <div className="w-full sm:w-80">
            <input className={`${inputClass(errors.tax_id)} tabular-nums`} inputMode="numeric" maxLength={13} value={buyer.tax_id}
              onChange={(e) => set("tax_id", e.target.value)}
              placeholder={company ? "เลขผู้เสียภาษี 13 หลัก" : "เลขบัตรประชาชน 13 หลัก"} aria-label="เลขผู้เสียภาษี" />
            {errors.tax_id && <p className="text-base text-red-600 mt-1">{errors.tax_id}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

// ขอบแดงเมื่อช่องนั้นผิด
function inputClass(error?: string) {
  if (error) return `${INPUT} ${INPUT_ERROR}`;
  return INPUT;
}

// ป้าย + ช่องกรอก + ข้อความแดงใต้ช่อง
//   span = กำหนดความกว้างเอง เช่น "sm:col-span-3" (ที่อยู่) / "w-32" (รหัสสาขา)
function Field({ label, error, span = "", children }: { label: string; error?: string; span?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${span}`}>
      <span className="text-base font-medium">{label}</span>
      {children}
      {error && <span className="block text-base text-red-600 mt-1">{error}</span>}
    </label>
  );
}

// ปุ่มเลือก 2 ทางติดกัน (แบบปุ่ม "วิธีคิดราคา" ใน mockup quotation-new-v2)
//   subtle = เรื่องรอง (สำนักงาน/สาขา): ปุ่มเล็กกว่า ตัวที่เลือกเป็นสีอ่อน ไม่เด่นเท่าประเภทผู้ซื้อ
function Segmented({ options, selected, onSelect, subtle = false }: {
  options: { key: string; label: string }[];
  selected: string;
  onSelect: (key: string) => void;
  subtle?: boolean;
}) {
  let size = "px-4 py-2 text-base";
  let on = "bg-foreground text-background";
  if (subtle) {
    size = "px-3 py-1.5 text-sm";
    on = "bg-primary/10 text-primary";
  }
  return (
    <div className="inline-flex rounded-xl border border-border bg-white p-1">
      {options.map((option) => (
        <button key={option.key} type="button" onClick={() => onSelect(option.key)}
          className={`rounded-lg font-semibold cursor-pointer transition-colors ${size} ${
            option.key === selected ? on : "text-muted-foreground hover:bg-muted"
          }`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
