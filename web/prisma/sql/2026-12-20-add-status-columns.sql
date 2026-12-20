-- เพิ่มคอลัมน์สถานะ + note (2026-12-20) · แบ็กอัพก่อนรัน: prisma/backups/2026-12-20/
-- รันใน transaction: พังกลางทาง = ย้อนกลับทั้งหมด

BEGIN;

-- บล็อก 1: เพิ่มคอลัมน์
ALTER TABLE quotation ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending';
ALTER TABLE quotation ADD COLUMN change_request_note TEXT;

ALTER TABLE contract ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending';
ALTER TABLE contract ADD COLUMN review_note TEXT;

ALTER TABLE invoice ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'issued';
ALTER TABLE invoice ADD COLUMN change_request_note TEXT;

-- บล็อก 2: แก้ข้อมูลเก่าให้สถานะตรงความจริง (ค่าเริ่มต้นใส่ให้ทุกแถวเหมือนกัน)

-- ใบเสนอราคาที่ยืนยันแล้ว → accepted
UPDATE quotation SET status = 'accepted' WHERE confirmed_at IS NOT NULL;

-- ลูกค้าขอแก้ค้างอยู่ → changes_requested + คัดลอกข้อความมา
--   คัดลอก ไม่ลบของเดิมใน details · โค้ดเดิมยังอ่าน details.change_request อยู่
UPDATE quotation
SET status = 'changes_requested',
    change_request_note = details->'change_request'->>'note'
WHERE confirmed_at IS NULL
  AND details->'change_request' IS NOT NULL
  AND details->'change_request' <> 'null'::jsonb;

-- ใบสัญญาที่ลูกค้าส่งใบเซ็นแล้ว → signed (รอแอดมินตรวจ)
UPDATE contract SET status = 'signed' WHERE signed_file_url IS NOT NULL;

COMMIT;
