export const quotation = {
    pending: ["accepted", "rejected","changes_requested"], //รออนุมัติ
    changes_requested: ["pending"], //ลูกค้าขอแก้ไข หรือรอแก้ไข
    accepted: [], //อนุมัติแล้ว
    rejected: [] //ไม่อนุมัติ
};

export const contract = {
  pending: ["signed"], //รอลูกค้าเซ็น
  signed: ["pending", "accepted"], //เซ็นแล้ว รอตรวจ
  accepted: [] //ตรวจสอบแล้ว
}

// จ่ายแล้วหรือยัง ดูที่ payment (status = "paid") ไม่เก็บซ้ำในใบแจ้งหนี้
export const invoice = {
  issued: ["changes_requested"], //ออกใบแล้ว 
  changes_requested: ["issued"] //ลูกค้าขอแก้ไข หรือรอแก้ไข
  
}

export const job = {
  pending : ["in_progress"], //รอดำเนินการ
  in_progress : ["completed"], //กำลังดำเนินการ
  completed: ["closed"], //ดำเนินการเสร็จสิ้น
  closed: [] //ปิดงาน
}

export const payment = {
  pending: ["paid", "expired"], //รอชำระ
  paid: [], //ชำระแล้ว
  expired: [] //QR หมดอายุ
}

//ส่วนเชื่อม ตารางนอก ไว้เชื่อมสถานะ นอกเอกสาร เช่น ใบแจ้งหนี้กับใบสัญญา
export const requires = {
  invoice: {contract:"accepted"}, //ใบสัญญาสถานะผ่านการตรวจสอบ->ใบแจ้งหนี้
}

// เช็คว่าเปลี่ยนจากสถานะปัจจุบันไปสถานะถัดไปได้ไหม คืน true / false ไม่ error · ใช้ใน API (ไม่ได้ = 409)
export function canTransition(flow: Record<string, string[]>, current: string, next: string): boolean {
    const allowed = flow[current] ?? [];
    return allowed.includes(next);
}

export function meetsRequirements(
  rule: Record<string, string>,
  current: Record<string, string>
): boolean {
  return Object.entries(rule).every(([key, value]) => {
    return current[key] === value;
  });
}
