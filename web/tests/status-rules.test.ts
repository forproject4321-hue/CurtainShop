// ทดสอบกฎสถานะ (lib/status-rules.ts)  รันด้วย: npm test
//   เทคนิค State Transition Testing (ISTQB) ใช้ตาราง transition เป็นตัวตั้ง
//   Valid   = เส้นที่อยู่ในตาราง ต้องได้ true
//   Invalid = เส้นที่ไม่อยู่ในตาราง (ข้ามขั้น / ออกจากสถานะจบ / สถานะที่ไม่มีจริง) ต้องได้ false
import { canTransition, contract, invoice, job, meetsRequirements, payment, quotation, requires } from "@/lib/status-rules";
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
    steps: ["canTransition(quotation, จาก, ไป)"],
    expected: "true",
  }, ([from, to]) => {
    expect(canTransition(quotation, from, to)).toBe(true);
  });

  // accepted / rejected → pending (แอดมินย้อน) ยังไม่ทำ รออาจารย์ → ตอนนี้ต้องได้ false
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
    steps: ["canTransition(quotation, จาก, ไป)"],
    expected: "false",
  }, ([from, to]) => {
    expect(canTransition(quotation, from, to)).toBe(false);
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
    steps: ["canTransition(contract, จาก, ไป)"],
    expected: "true",
  }, ([from, to]) => {
    expect(canTransition(contract, from, to)).toBe(true);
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
    steps: ["canTransition(contract, จาก, ไป)"],
    expected: "false",
  }, ([from, to]) => {
    expect(canTransition(contract, from, to)).toBe(false);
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
    steps: ["canTransition(invoice, จาก, ไป)"],
    expected: "true",
  }, ([from, to]) => {
    expect(canTransition(invoice, from, to)).toBe(true);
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
    steps: ["canTransition(invoice, จาก, ไป)"],
    expected: "false",
  }, ([from, to]) => {
    expect(canTransition(invoice, from, to)).toBe(false);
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
    steps: ["canTransition(job, จาก, ไป)"],
    expected: "true",
  }, ([from, to]) => {
    expect(canTransition(job, from, to)).toBe(true);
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
    steps: ["canTransition(job, จาก, ไป)"],
    expected: "false",
  }, ([from, to]) => {
    expect(canTransition(job, from, to)).toBe(false);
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
    steps: ["canTransition(payment, จาก, ไป)"],
    expected: "true",
  }, ([from, to]) => {
    expect(canTransition(payment, from, to)).toBe(true);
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
    steps: ["canTransition(payment, จาก, ไป)"],
    expected: "false",
  }, ([from, to]) => {
    expect(canTransition(payment, from, to)).toBe(false);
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
    steps: ["canTransition(contract, จาก, ไป)"],
    expected: "false (ไม่พังเป็น error)",
  }, ([from, to]) => {
    expect(canTransition(contract, from, to)).toBe(false);
  });
});

// ============================================================
// บล็อก 7: เงื่อนไขข้ามเอกสาร (requires + meetsRequirements)
//   ใบแจ้งหนี้ออกได้เมื่อใบสัญญาตรวจสอบแล้ว (accepted) เท่านั้น
// ============================================================
describe("เงื่อนไขก่อนออกใบแจ้งหนี้", () => {
  type Case = [string, Record<string, string>];

  const passCases: Case[] = [
    ["ใบสัญญาตรวจสอบแล้ว", { contract: "accepted" }],
  ];
  testCaseEach(STATE, passCases, {
    no: "12",
    category: "State Transition",
    scenario: "ใบแจ้งหนี้: เอกสารก่อนหน้าถึงสถานะที่กำหนด ออกได้",
    prerequisites: "ตาราง requires.invoice ใน lib/status-rules.ts",
    data: "contract = accepted",
    steps: ["meetsRequirements(requires.invoice, สถานะจริง)"],
    expected: "true",
  }, ([, current]) => {
    expect(meetsRequirements(requires.invoice, current)).toBe(true);
  });

  const blockCases: Case[] = [
    ["ใบสัญญายังไม่เซ็น", { contract: "pending" }],
    ["เซ็นแล้ว แต่แอดมินยังไม่ตรวจ", { contract: "signed" }],
    ["ยังไม่มีใบสัญญาเลย", {}],
    ["ใบเสนอราคาอนุมัติ แต่ไม่มีใบสัญญา", { quotation: "accepted" }],
  ];
  testCaseEach(STATE, blockCases, {
    no: "13",
    category: "State Transition",
    scenario: "ใบแจ้งหนี้: เอกสารก่อนหน้ายังไม่ถึงสถานะที่กำหนด ถูกบล็อก",
    prerequisites: "ตาราง requires.invoice ใน lib/status-rules.ts",
    data: "contract = pending, contract = signed, ไม่มีใบสัญญา, มีแค่ quotation = accepted",
    steps: ["meetsRequirements(requires.invoice, สถานะจริง)"],
    expected: "false",
  }, ([, current]) => {
    expect(meetsRequirements(requires.invoice, current)).toBe(false);
  });
});
