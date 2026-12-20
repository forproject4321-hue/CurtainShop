// ทดสอบกฎสถานะ (lib/status-rules.ts)  รันด้วย: npm test
//   เทคนิค State Transition Testing (ISTQB) ใช้ตาราง transition เป็นตัวตั้ง
//   Valid   = เส้นที่อยู่ในตาราง ต้องได้สถานะถัดไปคืนมา
//   Invalid = เส้นที่ไม่อยู่ในตาราง (ข้ามขั้น / ออกจากสถานะจบ / สถานะที่ไม่มีจริง) ต้อง error
import { contract, invoice, job, payment, quotation, transition } from "@/lib/status-rules";
import { testCaseEach } from "./test-case";

// ยังไม่มีเลข UC รองรับ → Additional Test
const STATE = { code: "ADD-STATE", ref: "-", verified: true };

// คู่สถานะ [จาก, ไป]
type Move = [string, string];

// ============================================================
// บล็อก 1: ใบเสนอราคา (quotation)
// ============================================================
describe("ใบเสนอราคา", () => {
  const validMoves: Move[] = [
    ["pending", "accepted"],
    ["pending", "rejected"],
    ["pending", "changes_requested"],
    ["changes_requested", "pending"],
  ];
  testCaseEach(STATE, validMoves, {
    no: "01",
    category: "State Transition",
    scenario: "ใบเสนอราคา: เส้นที่อนุญาตไปได้",
    prerequisites: "ตาราง quotation ใน lib/status-rules.ts",
    data: "pending→accepted, pending→rejected, pending→changes_requested, changes_requested→pending",
    steps: ["transition(quotation, จาก, ไป)"],
    expected: "คืนสถานะถัดไป",
  }, ([from, to]) => {
    expect(transition(quotation, from, to)).toBe(to);
  });

  // accepted / rejected → pending (แอดมินย้อน) ยังไม่ทำ รออาจารย์ → ตอนนี้ต้อง error
  const invalidMoves: Move[] = [
    ["changes_requested", "accepted"], // ขอแก้อยู่ อนุมัติไม่ได้
    ["accepted", "pending"],
    ["accepted", "rejected"],
    ["rejected", "pending"],
    ["rejected", "accepted"],
  ];
  testCaseEach(STATE, invalidMoves, {
    no: "02",
    category: "State Transition",
    scenario: "ใบเสนอราคา: เส้นที่ไม่อนุญาตถูกบล็อก",
    prerequisites: "ตาราง quotation ใน lib/status-rules.ts",
    data: "changes_requested→accepted, accepted→pending/rejected, rejected→pending/accepted",
    steps: ["transition(quotation, จาก, ไป)"],
    expected: "error Invalid transition",
  }, ([from, to]) => {
    expect(() => transition(quotation, from, to)).toThrow("Invalid transition");
  });
});

// ============================================================
// บล็อก 2: ใบสัญญา (contract)
// ============================================================
describe("ใบสัญญา", () => {
  const validMoves: Move[] = [
    ["pending", "signed"],   // ลูกค้าส่งใบที่เซ็นแล้ว
    ["signed", "accepted"],  // แอดมินตรวจผ่าน
    ["signed", "pending"],   // หลักฐานไม่ผ่าน / แอดมินแก้ใบ
  ];
  testCaseEach(STATE, validMoves, {
    no: "03",
    category: "State Transition",
    scenario: "ใบสัญญา: เส้นที่อนุญาตไปได้",
    prerequisites: "ตาราง contract ใน lib/status-rules.ts",
    data: "pending→signed, signed→accepted, signed→pending",
    steps: ["transition(contract, จาก, ไป)"],
    expected: "คืนสถานะถัดไป",
  }, ([from, to]) => {
    expect(transition(contract, from, to)).toBe(to);
  });

  const invalidMoves: Move[] = [
    ["pending", "accepted"],  // ข้ามขั้น: ยังไม่ส่งหลักฐาน
    ["accepted", "pending"],  // ตรวจผ่านแล้ว ย้อนไม่ได้
    ["accepted", "signed"],   // ตรวจผ่านแล้ว ส่งหลักฐานซ้ำไม่ได้
  ];
  testCaseEach(STATE, invalidMoves, {
    no: "04",
    category: "State Transition",
    scenario: "ใบสัญญา: เส้นที่ไม่อนุญาตถูกบล็อก",
    prerequisites: "ตาราง contract ใน lib/status-rules.ts",
    data: "pending→accepted, accepted→pending, accepted→signed",
    steps: ["transition(contract, จาก, ไป)"],
    expected: "error Invalid transition",
  }, ([from, to]) => {
    expect(() => transition(contract, from, to)).toThrow("Invalid transition");
  });
});

// ============================================================
// บล็อก 3: ใบแจ้งหนี้ (invoice)
// ============================================================
describe("ใบแจ้งหนี้", () => {
  const validMoves: Move[] = [
    ["issued", "changes_requested"],
    ["changes_requested", "issued"],
  ];
  testCaseEach(STATE, validMoves, {
    no: "05",
    category: "State Transition",
    scenario: "ใบแจ้งหนี้: เส้นที่อนุญาตไปได้",
    prerequisites: "ตาราง invoice ใน lib/status-rules.ts",
    data: "issued→changes_requested, changes_requested→issued",
    steps: ["transition(invoice, จาก, ไป)"],
    expected: "คืนสถานะถัดไป",
  }, ([from, to]) => {
    expect(transition(invoice, from, to)).toBe(to);
  });

  const invalidMoves: Move[] = [
    ["issued", "paid"],       // ใบแจ้งหนี้ไม่มีสถานะ paid (ดูจาก payment)
    ["issued", "issued"],     // อยู่สถานะเดิม ไม่ใช่การเปลี่ยน
  ];
  testCaseEach(STATE, invalidMoves, {
    no: "06",
    category: "State Transition",
    scenario: "ใบแจ้งหนี้: เส้นที่ไม่อนุญาตถูกบล็อก",
    prerequisites: "ตาราง invoice ใน lib/status-rules.ts",
    data: "issued→paid, issued→issued",
    steps: ["transition(invoice, จาก, ไป)"],
    expected: "error Invalid transition",
  }, ([from, to]) => {
    expect(() => transition(invoice, from, to)).toThrow("Invalid transition");
  });
});

// ============================================================
// บล็อก 4: งาน (job)
// ============================================================
describe("งาน", () => {
  const validMoves: Move[] = [
    ["pending", "in_progress"],
    ["in_progress", "completed"],
    ["completed", "closed"],
  ];
  testCaseEach(STATE, validMoves, {
    no: "07",
    category: "State Transition",
    scenario: "งาน: เส้นที่อนุญาตไปได้",
    prerequisites: "ตาราง job ใน lib/status-rules.ts",
    data: "pending→in_progress, in_progress→completed, completed→closed",
    steps: ["transition(job, จาก, ไป)"],
    expected: "คืนสถานะถัดไป",
  }, ([from, to]) => {
    expect(transition(job, from, to)).toBe(to);
  });

  const invalidMoves: Move[] = [
    ["pending", "completed"],   // ข้ามขั้น: ยังไม่เริ่มงาน
    ["completed", "in_progress"], // ย้อนไม่ได้
    ["closed", "pending"],      // ปิดงานแล้ว
  ];
  testCaseEach(STATE, invalidMoves, {
    no: "08",
    category: "State Transition",
    scenario: "งาน: เส้นที่ไม่อนุญาตถูกบล็อก",
    prerequisites: "ตาราง job ใน lib/status-rules.ts",
    data: "pending→completed, completed→in_progress, closed→pending",
    steps: ["transition(job, จาก, ไป)"],
    expected: "error Invalid transition",
  }, ([from, to]) => {
    expect(() => transition(job, from, to)).toThrow("Invalid transition");
  });
});

// ============================================================
// บล็อก 5: การชำระเงิน (payment)
// ============================================================
describe("การชำระเงิน", () => {
  const validMoves: Move[] = [
    ["pending", "paid"],
    ["pending", "expired"],
  ];
  testCaseEach(STATE, validMoves, {
    no: "09",
    category: "State Transition",
    scenario: "การชำระเงิน: เส้นที่อนุญาตไปได้",
    prerequisites: "ตาราง payment ใน lib/status-rules.ts",
    data: "pending→paid, pending→expired",
    steps: ["transition(payment, จาก, ไป)"],
    expected: "คืนสถานะถัดไป",
  }, ([from, to]) => {
    expect(transition(payment, from, to)).toBe(to);
  });

  const invalidMoves: Move[] = [
    ["paid", "paid"],       // จ่ายซ้ำ (เช่น webhook Stripe ส่งมา 2 รอบ)
    ["paid", "pending"],    // จ่ายแล้ว ย้อนไม่ได้
    ["expired", "paid"],    // QR หมดอายุแล้ว จ่ายไม่ได้
  ];
  testCaseEach(STATE, invalidMoves, {
    no: "10",
    category: "State Transition",
    scenario: "การชำระเงิน: เส้นที่ไม่อนุญาตถูกบล็อก",
    prerequisites: "ตาราง payment ใน lib/status-rules.ts",
    data: "paid→paid, paid→pending, expired→paid",
    steps: ["transition(payment, จาก, ไป)"],
    expected: "error Invalid transition",
  }, ([from, to]) => {
    expect(() => transition(payment, from, to)).toThrow("Invalid transition");
  });
});

// ============================================================
// บล็อก 6: สถานะที่ไม่มีอยู่จริง
// ============================================================
describe("สถานะที่ไม่มีในตาราง", () => {
  const unknownMoves: Move[] = [
    ["acepted", "pending"],    // สะกดผิด
    ["submitted", "accepted"], // ชื่อเก่าที่เปลี่ยนเป็น signed แล้ว
    ["", "pending"],           // ค่าว่าง
  ];
  testCaseEach(STATE, unknownMoves, {
    no: "11",
    category: "State Transition",
    scenario: "สถานะปัจจุบันไม่มีในตาราง ถูกบล็อก",
    prerequisites: "ตาราง contract ใน lib/status-rules.ts",
    data: "acepted, submitted, ค่าว่าง",
    steps: ["transition(contract, จาก, ไป)"],
    expected: "error Invalid transition (ไม่พังเป็น error อื่น)",
  }, ([from, to]) => {
    expect(() => transition(contract, from, to)).toThrow("Invalid transition");
  });
});
