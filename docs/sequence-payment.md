# Sequence: ชำระเงินด้วย QR / เงินสด / ขอแก้ไขใบแจ้งหนี้ / ยกเลิกงาน

เป็นแบบของเว็บจริง (กำลังเขียนโค้ด) · ดูเป็นภาพได้ที่ https://mermaid.live
สถานะตาม `web/lib/status-rules.ts`: payment = pending / paid / expired · invoice = issued / changes_requested

## ทำถึงไหนแล้ว (2026-12-31)

- [x] `lib/stripe.ts` · `cancelIntent` คืน true / false
- [x] `lib/payments.ts` → `markPaid`
- [x] `POST /api/liff/payments` ขอ QR
- [x] `POST /api/stripe/webhook` + LINE "ได้รับชำระเงินแล้ว"
- [x] `GET /api/liff/payments/[id]` polling
- [x] หน้าจอลูกค้า (LIFF) `/liff/payments/[id]` + `GET /api/liff/invoices/[id]`
- [x] ลองทั้งเส้นกับ Stripe โหมดทดสอบ + DB จริง (ขอ QR / หมดเวลา / จ่ายไม่สำเร็จ / จ่ายสำเร็จ / Stripe แจ้งซ้ำ)
- [x] เทสหน้าจอ `e2e/payment.spec.ts`
- [x] route เงินสดของแอดมิน + หน้ารายการใบแจ้งหนี้
- [x] กันแอดมิน 2 คนรับเงินใบเดียวกันพร้อมกัน (ล็อกแถวใบแจ้งหนี้ + เช็กซ้ำใน transaction)
- [x] LINE "รอดำเนินการ" ตอนจ่ายมัดจำแล้วงานถูกสร้าง (QR + เงินสด)
- [ ] ← ต่อไป: ใบเสร็จ + ใบกำกับภาษี

ค้างไว้ทำทีหลัง
- **polling ยังไม่ส่ง `invoice_status`** (ภาพข้อ 1 วาดไว้แล้ว) เพิ่มตอนทำปุ่มแก้ไข/ยกเลิกใบแจ้งหนี้
- ใบแจ้งหนี้จะมี `changes_requested` ไหม ยังไม่ตัดสินใจ (ถ้าไม่มี ตัดภาพข้อ 2 ทิ้ง) · ยกเลิก (`cancelled`) มีแน่
- ตอนทำยกเลิกงาน: `markPaid` ต้องไม่สร้างงานถ้าใบแจ้งหนี้เป็น `cancelled`
- งวดคงเหลือ (`balance`): ปิดงาน (`closed`) หลังออกใบเสร็จ + ใบกำกับภาษี ไม่ใช่ใน `markPaid`
- เทส `TC-ADD-SES-03` ล้มเองประมาณ 6% ของครั้ง (เทสแก้ตัวอักษรท้าย token แล้วบางครั้งค่าเท่าเดิม) ไม่ใช่ช่องโหว่

## 1. ชำระเงินด้วย QR Code พร้อมเพย์

```mermaid
sequenceDiagram
    actor C as ลูกค้า
    participant F as Frontend (LIFF)
    participant B as Backend
    participant S as Stripe
    participant D as Database
    participant L as LINE

    C->>F: เลือกชำระด้วย QR / ขอ QR ใหม่
    F->>B: POST /api/liff/payments (invoice_id)
    B->>D: ดึงใบแจ้งหนี้ การชำระเงิน และอีเมลลูกค้า
    D-->>B: ยอดที่ต้องชำระ + สถานะ + QR เดิม
    break ใบแจ้งหนี้ไม่ใช่ issued / ชำระแล้ว / ไม่มีอีเมล
        B-->>F: ไม่สามารถสร้าง QR ได้
        F-->>C: แสดงข้อความแจ้งเตือน
    end
    opt มี QR เดิมค้างอยู่
        B->>S: ยกเลิก PaymentIntent เดิม
        S-->>B: ผลการยกเลิก
        B->>D: อัปเดต payment เดิม (status = expired)
    end
    B->>S: สร้าง PaymentIntent (PromptPay)
    S-->>B: รหัสอ้างอิง + รูป QR
    B->>D: บันทึก payment (status = pending)
    B-->>F: รูป QR + เวลาหมดอายุ
    F-->>C: แสดง QR

    par ลูกค้าชำระเงิน
        C->>S: สแกน QR และชำระผ่านแอปธนาคาร
        S->>B: Webhook payment_intent.succeeded
        B->>B: ตรวจลายเซ็น
        B->>D: อัปเดต payment (status = paid)
        opt เป็นงวดมัดจำ
            B->>D: สร้างงาน (status = pending)
        end
        B->>L: ส่งแจ้งเตือนรับเงินแล้ว
        L-->>C: ข้อความแจ้งเตือน
        opt เป็นงวดมัดจำ
            B->>L: ส่งแจ้งเตือนงานรอดำเนินการ
            L-->>C: ข้อความแจ้งเตือน
        end
        B-->>S: 200 OK
        Note over B: ดำเนินการต่อที่แผนภาพออกใบเสร็จ
    and ตรวจสอบสถานะ
        loop ทุก 3 วินาที จนกว่าสถานะไม่ใช่ pending
            F->>B: GET /api/liff/payments/{id}
            B->>D: อ่าน payment และใบแจ้งหนี้
            D-->>B: สถานะ payment + สถานะใบแจ้งหนี้ + รหัสอ้างอิง
            opt payment = pending
                B->>S: ดึงข้อมูล PaymentIntent
                S-->>B: เวลาที่สร้าง + รูป QR
                B->>B: ตรวจว่าเกิน 10 นาทีหรือไม่
                opt เกินเวลาที่กำหนด
                    B->>S: ยกเลิก PaymentIntent
                    S-->>B: ผลการยกเลิก
                    B->>D: อัปเดต payment (status = expired)
                end
            end
            B-->>F: สถานะ payment + สถานะใบแจ้งหนี้
        end
    end

    alt payment = paid
        F-->>C: ซ่อน QR และแสดงหน้าชำระเงินเรียบร้อย
    else ใบแจ้งหนี้ = changes_requested
        F-->>C: ซ่อน QR และปุ่มชำระ แสดงสถานะรอร้านแก้ไข
    else ใบแจ้งหนี้ = cancelled
        F-->>C: ซ่อน QR และปุ่มชำระ แสดงสถานะยกเลิกแล้ว
    else payment = expired
        F-->>C: แสดง QR หมดอายุ และปุ่มขอ QR ใหม่
    end
```

### ลำดับเขียนโค้ด

1. `lib/stripe.ts`: ย้ายจาก mock · แก้ `cancelIntent` ให้คืนผลว่ายกเลิกได้ไหม (mock กลืน error ทิ้ง)
2. `lib/payments.ts` → `markPaid`: Stripe แจ้งสำเร็จ = `paid` เสมอ แม้เป็น `expired` ไปแล้ว · ถ้าเป็น `paid` อยู่แล้วไม่ทำซ้ำ · มัดจำ = สร้างงาน · อยู่ใน transaction เดียวกัน
3. `POST /api/liff/payments` (สร้าง QR)
   - ไม่ได้ login → 401 · ไม่ใช่ใบของลูกค้าคนนี้ → 404
   - ไม่มีอีเมล → 400 · สถานะไม่ใช่ `issued` หรือมี payment ที่ `paid` → 409
   - ยอดเงินมาจาก DB เท่านั้น ไม่รับจากหน้าเว็บ
   - มี QR เดิม → ยกเลิกที่ Stripe ก่อน แล้วค่อยเปลี่ยนเป็น `expired` · ยกเลิกไม่ได้ → 409 ไม่สร้าง QR ใหม่
   - สร้าง PaymentIntent → บันทึก `pending` → 201 · Stripe error → 502
4. `POST /api/stripe/webhook`
   - อ่าน body ดิบ (`req.text()`) → ตรวจลายเซ็น ไม่ผ่าน → 400
   - หา payment จาก `qr_ref` ไม่เจอ → 200
   - `succeeded` → `markPaid` · `payment_failed` / `canceled` → `expired` เฉพาะที่ยัง `pending`
   - commit แล้วค่อยส่ง LINE · DB error → 500 (Stripe ส่งซ้ำเอง)
5. `GET /api/liff/payments/[id]` (polling)
   - ตอบทั้ง `status` และ `invoice_status` (มีแค่ `expired` หน้าเว็บแยกไม่ออกว่าหมดเวลา หรือใบถูกแก้/ยกเลิก)
   - ไม่ใช่ payment ของลูกค้าคนนี้ → 404
   - `pending` และเกิน 10 นาที → ยกเลิกที่ Stripe สำเร็จก่อน แล้วค่อยเปลี่ยนเป็น `expired` · ยกเลิกไม่ได้ = คง `pending` ไว้ รอ webhook
6. หน้า LIFF: เลือกช่องทาง → QR + นับเวลา → polling ทุก 3 วินาที → แสดงผลตามตารางข้อ 4

## 1.1 ชำระเงินด้วยเงินสด (แอดมินรับหน้าร้าน)

```mermaid
sequenceDiagram
    actor A as แอดมิน
    participant F as Frontend (Admin)
    participant B as Backend
    participant S as Stripe
    participant D as Database
    participant L as LINE
    actor C as ลูกค้า

    A->>F: กดรับเงินสดที่ใบแจ้งหนี้
    F-->>A: แสดงยอด ชื่อลูกค้า และงวด ให้ตรวจสอบ
    A->>F: กดยืนยันรับเงินสด
    F->>B: POST /api/admin/invoices/{id}/cash
    B->>D: ดึงใบแจ้งหนี้และการชำระเงิน
    D-->>B: ยอดที่ต้องชำระ + สถานะ + QR ที่ค้างอยู่
    break ใบแจ้งหนี้ไม่ใช่ issued หรือชำระแล้ว
        B-->>F: 409 ไม่สามารถรับเงินได้
        F-->>A: แสดงข้อความแจ้งเตือน
    end
    opt มี QR ค้างอยู่
        B->>S: ยกเลิก PaymentIntent
        S-->>B: ผลการยกเลิก
        break ยกเลิกไม่ได้ (ลูกค้าอาจเพิ่งชำระผ่าน QR)
            B-->>F: 409 ให้รอสักครู่แล้วลองใหม่
            F-->>A: แสดงข้อความแจ้งเตือน
        end
    end

    Note over B,D: เริ่ม transaction
    B->>D: ล็อกใบแจ้งหนี้ และตรวจซ้ำว่าชำระแล้วหรือยัง
    D-->>B: ผลการตรวจสอบ
    break แอดมินคนอื่นรับเงินไปแล้ว
        B-->>F: 409 ใบนี้ชำระแล้ว
        F-->>A: แสดงข้อความแจ้งเตือน
    end
    B->>D: บันทึก payment (เงินสด, status = paid, ผู้รับเงิน)
    B->>D: อัปเดต payment ของ QR ที่ค้าง (status = expired)
    opt เป็นงวดมัดจำ
        B->>D: สร้างงาน (status = pending)
    end
    Note over B,D: จบ transaction

    B->>L: ส่งแจ้งเตือนรับเงินแล้ว
    L-->>C: ข้อความแจ้งเตือน
    opt เป็นงวดมัดจำ
        B->>L: ส่งแจ้งเตือนงานรอดำเนินการ
        L-->>C: ข้อความแจ้งเตือน
    end
    B-->>F: 201 บันทึกสำเร็จ
    F-->>A: แสดงหน้ารับเงินแล้ว
    Note over B: ดำเนินการต่อที่แผนภาพออกใบเสร็จ
```

- ยอดเงินมาจาก DB เท่านั้น ไม่รับจากหน้าเว็บ
- ล็อก + ตรวจซ้ำ: กันแอดมิน 2 คนรับเงินใบเดียวกันพร้อมกัน
- โค้ด: `web/app/api/admin/invoices/[id]/cash/route.ts` · บันทึก paid / ปิด QR ใน DB / สร้างงาน อยู่ใน `markPaid` ใช้ร่วมกับ QR

## 2. ลูกค้าขอแก้ไขใบแจ้งหนี้ (ก่อนชำระเงิน)

```mermaid
sequenceDiagram
    actor C as ลูกค้า
    actor A as แอดมิน
    participant F as Frontend
    participant B as Backend
    participant S as Stripe
    participant D as Database
    participant FA as FlowAccount
    participant L as LINE

    C->>F: กดขอแก้ไข และกรอกรายละเอียด
    F->>B: POST /api/liff/invoices/{id}/request-change
    B->>D: ดึงใบแจ้งหนี้และการชำระเงิน
    D-->>B: สถานะ + QR ที่ค้างอยู่
    break ใบแจ้งหนี้ไม่ใช่ issued หรือชำระแล้ว
        B-->>F: 409 ไม่สามารถขอแก้ไขได้
        F-->>C: แสดงข้อความแจ้งเตือน
    end
    opt มี QR ค้างอยู่
        B->>S: ยกเลิก PaymentIntent
        S-->>B: ผลการยกเลิก
        B->>D: อัปเดต payment (status = expired)
    end
    B->>D: อัปเดตใบแจ้งหนี้ (changes_requested + รายละเอียด)
    B-->>F: บันทึกสำเร็จ
    F-->>C: ซ่อนปุ่มชำระเงิน และแสดงสถานะรอแก้ไข

    A->>FA: แก้ไขใบแจ้งหนี้
    A->>F: กดแก้เสร็จ
    F->>B: POST /api/admin/invoices/{id}/resolve-change
    B->>D: อ่านใบแจ้งหนี้และรายละเอียดที่ขอแก้
    D-->>B: ข้อมูลใบแจ้งหนี้
    B->>FA: ดึงยอดล่าสุด
    FA-->>B: ยอดล่าสุด
    B->>D: อัปเดตใบแจ้งหนี้ (issued + ยอดใหม่ + ล้างรายละเอียด)
    B->>L: แจ้งว่าแก้ไขแล้ว
    L-->>C: ข้อความแจ้งเตือน
    B-->>F: บันทึกสำเร็จ
    F-->>A: แสดงสถานะออกใบแล้ว
```

### ลำดับเขียนโค้ด

1. `request-change`: 401 → 404 → `canTransition(invoice, status, "changes_requested")` ไม่ได้ หรือมี `paid` → 409 → ยกเลิก QR (ยกเลิกไม่ได้ → 409 หยุด) → บันทึก `status` + `change_request_note` · ดูท่าจาก `api/liff/quotations/[id]/request-change`
2. `resolve-change`: `getSession` 401 → 404 → `canTransition(..., "issued")` 409 → เก็บ note ใส่ตัวแปร → ดึงยอด FA (ไม่ได้ → 502) → บันทึก `issued`, ยอดใหม่, note = null → ส่ง LINE พร้อม note
3. หน้าลูกค้า: `changes_requested` = ซ่อนปุ่มชำระและ QR

ต้องลองใน sandbox ก่อน: ดึงใบแจ้งหนี้ทีละใบจาก FA ได้ไหม (ของ tax-invoices ได้ 403)

## 3. แอดมินยกเลิกงาน (ก่อนชำระเงิน)

ทำหลังหน้าชำระเงินเสร็จ · ต้องเพิ่มสถานะ `cancelled` ใน quotation / contract / invoice ก่อน

```mermaid
sequenceDiagram
    actor A as แอดมิน
    participant F as Frontend (Admin)
    participant B as Backend
    participant S as Stripe
    participant FA as FlowAccount
    participant D as Database

    A->>F: กดยกเลิกงาน และยืนยัน
    F->>B: POST /api/admin/quotations/{id}/cancel
    B->>D: ดึงใบเสนอราคา ใบสัญญา ใบแจ้งหนี้ และการชำระเงิน
    D-->>B: ข้อมูลเอกสารของงาน
    break ชำระเงินแล้ว หรือยกเลิกไปแล้ว
        B-->>F: 409 ไม่สามารถยกเลิกได้
        F-->>A: แสดงข้อความแจ้งเตือน
    end
    opt มี QR ค้างอยู่
        B->>S: ยกเลิก PaymentIntent
        S-->>B: ผลการยกเลิก
        B->>D: อัปเดต payment (status = expired)
    end
    opt มีใบแจ้งหนี้
        B->>FA: ยกเลิกใบแจ้งหนี้ (void)
        FA-->>B: ผลการยกเลิก
    end
    B->>FA: เปลี่ยนใบเสนอราคาเป็นไม่อนุมัติ
    FA-->>B: ผลการเปลี่ยนสถานะ
    B->>D: อัปเดตเอกสารทั้งหมดของงาน (status = cancelled)
    B-->>F: ยกเลิกสำเร็จ
    F-->>A: แสดงสถานะยกเลิกแล้ว
```

### ลำดับเขียนโค้ด

1. `status-rules.ts`: เพิ่ม `cancelled` 3 เอกสาร
2. route `cancel`: 401 → 404 → มี `paid` 409 → ยกเลิก QR (ไม่ได้ → 409 หยุด) → FA (ไม่ผ่าน → 502 ไม่บันทึก) → อัปเดต 3 ตารางใน `$transaction` เดียว
3. ใบเสนอราคาใน FA ต้อง `status/awaiting` ก่อน แล้วค่อย `status/rejected` (ขั้น rejected ยังไม่ได้ลองกับใบที่เคยออกใบแจ้งหนี้)
4. `lib/dashboard.ts`: ไม่นับเอกสารที่ยกเลิกในยอดขายและยอดค้างชำระ

## 4. ใบแจ้งหนี้ถูกแก้ไข/ยกเลิก แล้ว payment กับหน้าจอเป็นอย่างไร

| เหตุการณ์ | invoice | payment ที่ `pending` | หน้าจอลูกค้า | หลังบ้าน |
|---|---|---|---|---|
| ลูกค้าขอแก้ไข | `changes_requested` | `expired` | ซ่อน QR + ปุ่มชำระ แสดง "รอร้านแก้ไข" | สร้าง QR / รับเงินสด → 409 |
| ร้านแก้เสร็จ | `issued` (ยอดใหม่) | แถวเดิมคง `expired` | แสดงปุ่มชำระ + ยอดใหม่ | กดขอ QR = สร้าง payment แถวใหม่ |
| ร้านยกเลิกงาน | `cancelled` | `expired` | ซ่อน QR + ปุ่มชำระ แสดง "ยกเลิกแล้ว" | สร้าง QR / รับเงินสด → 409 ถาวร |
| QR ครบ 10 นาที | `issued` | `expired` | แสดง "QR หมดอายุ" + ปุ่มขอ QR ใหม่ | สร้าง QR ใหม่ได้ |
| ชำระแล้ว | `issued` | `paid` | แสดงหน้าสำเร็จ | แก้ไข / ยกเลิก → 409 |

กฎ
- payment ใช้ `expired` ไม่เพิ่ม `cancelled`: แปลว่า "QR นี้ใช้ไม่ได้แล้ว" ส่วนสาเหตุดูที่สถานะใบแจ้งหนี้
- ไม่มี payment ที่ `pending` = ไม่ต้องทำอะไรกับ payment
- เปลี่ยนใน DB อย่างเดียวไม่พอ ต้องยกเลิก PaymentIntent ที่ Stripe ก่อน ไม่งั้นรูป QR ที่แคปไว้ยังจ่ายได้
- ยกเลิกที่ Stripe ไม่ได้ → หยุด ไม่แก้/ไม่ยกเลิกใบ (ลูกค้าอาจจ่ายไปแล้ว รอ webhook)
- หน้าเว็บเช็กตามลำดับ: `paid` → สถานะใบแจ้งหนี้ → `expired` → `pending`
- การซ่อนปุ่มเป็นแค่การแสดงผล ตัวกันจริงคือ 409 ที่หลังบ้าน (route สร้าง QR และ route รับเงินสด)

ฟังก์ชันที่ใช้ร่วมกัน (`lib/payments.ts`)
- `expirePendingQr(invoiceId)`: หา payment `pending` → ยกเลิกที่ Stripe → `expired` · คืน true / false · เรียกจากขอ QR ใหม่ / ขอแก้ไข / ยกเลิกงาน
- `canPay(invoice)`: เป็น `issued` และไม่มี payment ที่ `paid` · เรียกจาก route สร้าง QR และ route รับเงินสด
