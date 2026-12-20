# โน้ต: เทสเคส + รายงานผลทดสอบ (15 ธ.ค. 2569)

## 1. รูปแบบเทส (ตามรายงานตัวอย่าง KMUTNB Shop)

- ทุกเทสเขียนด้วย `testCase(group, { ... }, async () => { ...expect... })` จาก `web/tests/test-case.ts`
- ช่องที่ต้องใส่: `no`, `category`, `scenario`, `prerequisites`, `data`, `steps`, `expected`
- Actual Results + ผล มาจากการรันจริง ไม่ได้พิมพ์เอง
- เทสที่ลองหลายค่า (เช่น id "abc", "0", "-1") ใช้ `testCaseEach` → นับเป็น 1 เทสเคส ผ่านเมื่อทุกค่าผ่าน
- โค้ดข้างในเทส (`expect`) ไม่ได้แก้ แค่เปลี่ยนวิธีประกาศเทส

## 2. รหัสเทส (อิงเลข UC ในเล่ม)

| กลุ่ม | ไฟล์ | รหัส | จำนวน |
|---|---|---|---|
| UC 11 เข้าสู่ระบบ | `admin-login.test.ts` | `TC-UC11-01`–`12` | 12 |
| UC 12 ใบเสนอราคา | `admin-quotations.test.ts` (01–21), `quotation.test.ts` (22–38) | `TC-UC12-01`–`38` | 38 |
| ใบประเมินราคา (UC ?) | `admin-estimates.test.ts` | `TC-EST-01`–`10` | 10 |
| สูตรราคา (UC ?) | `pricing.test.ts` | `TC-PRICE-01`–`14` | 14 |
| ลูกค้าดู / แจ้งแก้ / ยืนยันใบเสนอราคา (UC ?) | `liff-quotations.test.ts` | `TC-LQT-01`–`17` | 17 |
| Additional: กันสิทธิ์ | `admin-auth.test.ts` | `TC-ADD-AUTH-01`–`11` | 11 |
| Additional: session | `session.test.ts` | `TC-ADD-SES-01`–`09` | 9 |
| Additional: logout | `admin-logout.test.ts` | `TC-ADD-OUT-01`–`07` | 7 |
| Additional: แบ่งหน้า | `pagination.test.ts` | `TC-ADD-PAGE-01`–`14` | 14 |

- รวม 132 เทสเคส (Jest รันจริง 145 ครั้ง เพราะนับค่าที่ลองซ้ำแยกกัน) · ผ่านทั้งหมด 100% (15 ธ.ค. 2569)
- Additional = ไม่มี UC รองรับ ไม่นับเป็น coverage ของ UC (เหมือนในรายงานตัวอย่าง)
- logout ยังไม่มี UC ในเล่ม → ถ้าเพิ่ม UC แล้ว เปลี่ยนจาก `ADD-OUT` เป็นเลข UC นั้น

### รหัสเก่า → ใหม่

- `TC-L01`–`L12` → `TC-UC11-01`–`12`
- `TC-QA01`–`QA21` → `TC-UC12-01`–`21` · `TC-Q01`–`Q17` → `TC-UC12-22`–`38`
- `TC-E01`–`E10` → `TC-EST-01`–`10`
- `TC-A01`–`A11` → `TC-ADD-AUTH-01`–`11` · `TC-S01`–`S09` → `TC-ADD-SES-01`–`09`
- `TC-O01`–`O07` → `TC-ADD-OUT-01`–`07` · `TC-P01`–`P14` → `TC-ADD-PAGE-01`–`14`
- สูตรราคาเดิมไม่มีรหัส → `TC-PRICE-01`–`14`

## 3. รายงาน HTML

- รัน `npm run test:report` (ในโฟลเดอร์ `web`) → เปิด `web/test-report/index.html`
- โค้ดสร้างรายงาน: `web/scripts/test-report.mjs`
- หน้าตาเหมือนตัวอย่าง: การ์ดสรุป 4 ใบ · ขอบเขตและวิธีทดสอบ · Coverage Overview · ตาราง Test Cases 11 คอลัมน์ · Additional Tests · สรุปผลรวม
- เทสไม่ผ่าน → ขึ้นตัวแดงพร้อม error และอยู่ใน "รายการที่ไม่ผ่าน" (ลองทำพังโดยตั้งใจแล้ว ขึ้นถูก)
- `npm test` ธรรมดาไม่เขียนไฟล์รายงาน
- [ ] ยังไม่ได้เปิดดูหน้ารายงานในเบราว์เซอร์จริง

## 4. ยังต้องทำ

- [ ] เทียบเลข UC กับเล่ม: ใบประเมินราคา (10 เคส) + สูตรราคา (14 เคส น่าจะ UC 4–5) + ใบเสนอราคาฝั่งลูกค้า LQT (17 เคส) · ในรายงานขึ้นสีเหลือง "ตรวจเลข UC"
  - แก้บรรทัดเดียวบนสุดของไฟล์ เช่น `{ code: "EST", ref: "UC ?", verified: false }` → `{ code: "UC9", ref: "UC 9", verified: true }`
- [ ] UC 14 แดชบอร์ด ยังไม่มีเทส (`lib/dashboard.ts`) ดู `notes-dashboard.md` ข้อ 4
- แก้แล้ว: เทสที่เคยไม่ผ่าน `TC-A07` (ตอนนี้ `TC-ADD-AUTH-07`) เพิ่ม `role: "owner"` ในผลที่คาดหวัง

## 5. ไอเดีย: State Transition Testing (19 ธ.ค. 2569 ยังไม่ทำ)

- เทคนิค Black-box (อยู่ใน ISTQB แบบเดียวกับ Equivalence Partitioning / Boundary Value) → ใช้ state diagram / transition table เป็นตัวตั้ง
- ใช้ได้กับ quotation, job, payment (ตาราง transition ดู `notes-document-status.md` หัวข้อ "ไอเดีย: State Machine")
- ออกเทส 2 แบบ:
  - **Valid**: เส้นที่ควรไปได้ต้องไปได้ เช่น payment pending → จ่ายมัดจำ → paid + job pending
  - **Invalid**: เส้นที่ห้ามไปต้องโดนบล็อก เช่น quotation approved → แก้ราคา → 409 · payment paid → จ่ายซ้ำ (webhook Stripe ส่งมา 2 รอบ) · job completed → กดเริ่มงาน
- บั๊กมักอยู่ฝั่ง invalid
- ในเล่ม/คู่มือ UAT อ้างได้ว่าใช้เทคนิค State Transition Testing · unit test วนเช็คทุกคู่สถานะจากตาราง transition ได้
