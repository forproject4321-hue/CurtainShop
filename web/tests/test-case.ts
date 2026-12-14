// รูปแบบเทสเคส (แบบเดียวกับรายงานทดสอบระบบ): ทุกเทสบอก
//   Test Case ID · Requirement Reference (เลข UC ในเล่ม) · Category · Scenario
//   Prerequisites · Test Data · Test Steps · Expected Results
//   ส่วน Actual Results กับ ผล มาจากการรันจริง (npm run test:report → test-report/index.html)
//
// ใช้ในไฟล์เทส:
//   const group = { code: "UC11", ref: "UC 11", verified: true };
//   testCase(group, { no: "01", category: "...", ... }, async () => { ...expect... });
//   → ชื่อเทส "TC-UC11-01 <scenario>"
//
// เทสที่ไม่มี UC รองรับ (session, logout, แบ่งหน้า) → code ขึ้นต้นด้วย ADD- และ ref: "-"
//   เหมือน Additional Test ในรายงาน: ไม่นับเป็น coverage ของ UC
// เลข UC ที่ยังไม่แน่ใจ → verified: false รายงานจะขึ้นสีเหลือง "ตรวจเลข UC" (แก้ที่ group บนสุดของไฟล์ที่เดียว)
import fs from "node:fs";
import path from "node:path";

// ============================================================
// บล็อก 1: ข้อมูลของเทสเคส
// ============================================================
// กลุ่มเทส = 1 UC (หรือ 1 เรื่องใน Additional Test)
export type CaseGroup = {
  code: string;       // ส่วนกลางของรหัส เช่น "UC11" → TC-UC11-01
  ref: string;        // ช่อง Requirement Reference เช่น "UC 11" หรือ "-"
  verified: boolean;  // false = ยังไม่ได้เทียบเลข UC กับเล่ม
};

// ช่องของเทสเคส 1 ตัว (ตามตารางในรายงาน)
export type CaseInfo = {
  no: string;            // ลำดับในกลุ่ม เช่น "01"
  category: string;      // เช่น Authentication, Validation, Business Logic
  scenario: string;      // สถานการณ์ที่ทดสอบ
  prerequisites: string; // สิ่งที่ต้องมีก่อน เช่น "login อยู่ (admin_id 2)"
  data: string;          // ข้อมูลที่ส่งเข้าไป
  steps: string[];       // ขั้นตอน
  expected: string;      // ผลที่คาดหวัง
};

// ============================================================
// บล็อก 2: เก็บข้อมูลเทสเคสไว้ทำรายงาน
// ============================================================
// เขียนลงไฟล์เฉพาะตอน npm run test:report (มีตัวแปร TEST_REPORT_DIR) · npm test ธรรมดาไม่เขียนอะไร
const records: object[] = [];
let saveRegistered = false;

// ชื่อไฟล์เทสที่กำลังรัน เช่น "admin-login.test.ts"
function currentTestFile() {
  return path.basename(expect.getState().testPath ?? "unknown");
}

function saveRecord(group: CaseGroup, info: CaseInfo) {
  const reportDir = process.env.TEST_REPORT_DIR;
  if (!reportDir) return;

  const testFile = currentTestFile();
  records.push({ ...info, id: caseId(group, info), ref: group.ref, verified: group.verified, file: `tests/${testFile}` });

  // ลงทะเบียนครั้งเดียวต่อไฟล์: รันเทสครบแล้วเขียน test-report/cases/<ไฟล์>.json
  if (!saveRegistered) {
    saveRegistered = true;
    afterAll(() => {
      fs.mkdirSync(reportDir, { recursive: true });
      fs.writeFileSync(path.join(reportDir, `${testFile}.json`), JSON.stringify(records, null, 2));
    });
  }
}

// { code: "UC11" } + { no: "01" } → "TC-UC11-01"
function caseId(group: CaseGroup, info: CaseInfo) {
  return `TC-${group.code}-${info.no}`;
}

// ============================================================
// บล็อก 3: ประกาศเทส
// ============================================================
// เทส 1 ตัว → ชื่อเทส "TC-UC11-01 username + รหัสถูก → login สำเร็จ"
export function testCase(group: CaseGroup, info: CaseInfo, run: jest.ProvidesCallback) {
  saveRecord(group, info);
  test(`${caseId(group, info)} ${info.scenario}`, run);
}

// เทสเดียวลองหลายค่า → ชื่อเทส "TC-EST-04 รหัสใบประเมินผิด ['abc']", "... ['0']", ...
//   ในรายงานนับเป็น 1 เทสเคส ผ่านเมื่อทุกค่าผ่าน
export function testCaseEach<T>(group: CaseGroup, values: T[], info: CaseInfo, run: (value: T) => Promise<void> | void) {
  saveRecord(group, info);
  const rows = values.map((value) => [value]);
  test.each(rows)(`${caseId(group, info)} ${info.scenario} [%p]`, run);
}
