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

// เช็คว่าเปลี่ยนจากสถานะปัจจุบันไปสถานะถัดไปได้ไหม ถ้าไม่ได้ = error
export function transition(flow:Record<string, string[]>, current: string, next: string) {
    const allowed = flow[current] ?? [];

    if (!allowed.includes(next)) {
        throw new Error("Invalid transition");
    }
    return next;
}

// เหมือน transition แต่คืน true / false ไม่ error · ใช้ใน API (ไม่ได้ = 409)
export function canTransition(flow: Record<string, string[]>, current: string, next: string): boolean {
    const allowed = flow[current] ?? [];
    return allowed.includes(next);
}
