// สร้างรายงานผลการทดสอบ (หน้า HTML) แบบเดียวกับรายงานทดสอบระบบในเล่ม
//   รันด้วย: npm run test:report  →  เปิดไฟล์ test-report/index.html ในเบราว์เซอร์
//
// ทำ 3 ขั้น:
//   1. รัน Jest จริงทุกไฟล์ → ได้ผลผ่าน / ไม่ผ่านของแต่ละเทส (test-report/results.json)
//      ระหว่างรัน tests/test-case.ts เขียนข้อมูลเทสเคส (UC, ขั้นตอน, ผลที่คาดหวัง) ลง test-report/cases/
//   2. จับคู่ข้อมูลเทสเคสกับผลรันด้วยรหัส เช่น "TC-UC11-01"
//   3. เขียนหน้า HTML
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPORT_DIR = "test-report";
const CASES_DIR = path.join(REPORT_DIR, "cases");
const RESULTS_FILE = path.join(REPORT_DIR, "results.json");
const HTML_FILE = path.join(REPORT_DIR, "index.html");
const JEST_BIN = path.join("node_modules", "jest", "bin", "jest.js");
const RUN_COMMAND = "npm run test:report";

// ============================================================
// บล็อก 1: รัน Jest
// ============================================================
// ลบผลเก่าก่อน กันเทสที่ถูกลบไปแล้วค้างอยู่ในรายงาน
fs.rmSync(REPORT_DIR, { recursive: true, force: true });
fs.mkdirSync(CASES_DIR, { recursive: true });

console.log("กำลังรันเทส...");
const startedAt = Date.now();
const jestRun = spawnSync(process.execPath, [JEST_BIN, "--json", `--outputFile=${RESULTS_FILE}`], {
  env: { ...process.env, TEST_REPORT_DIR: CASES_DIR },
  stdio: "inherit",
});
const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

// เทสไม่ผ่าน = Jest จบด้วย exit code 1 แต่ยังมีผลให้ทำรายงาน · ไม่มีไฟล์ผล = รันไม่ขึ้นเลย
if (!fs.existsSync(RESULTS_FILE)) {
  console.error("Jest ไม่ได้สร้างไฟล์ผล (exit code " + jestRun.status + ")");
  process.exit(1);
}

// ============================================================
// บล็อก 2: จับคู่ข้อมูลเทสเคสกับผลรัน
// ============================================================
const jestResults = JSON.parse(fs.readFileSync(RESULTS_FILE, "utf8"));

// ผลรันทุกเทส เช่น [{ title: "TC-UC11-01 username + ...", status: "passed", failureMessages: [] }]
const runResults = [];
for (const fileResult of jestResults.testResults) {
  for (const assertion of fileResult.assertionResults) {
    runResults.push(assertion);
  }
}

// ข้อมูลเทสเคสจากทุกไฟล์เทส
const cases = [];
for (const fileName of fs.readdirSync(CASES_DIR)) {
  const fileCases = JSON.parse(fs.readFileSync(path.join(CASES_DIR, fileName), "utf8"));
  for (const testCase of fileCases) {
    cases.push(testCase);
  }
}

// ผลของเทสเคส 1 ตัว: ผ่านเมื่อทุกเทสที่ขึ้นต้นด้วยรหัสนี้ผ่าน (tc แบบลองหลายค่า มีหลายเทส)
//   "TC-UC11-01" → { passed: true, runs: 1, actual: "..." }
function resultOf(caseId) {
  const runs = runResults.filter((run) => run.title.startsWith(caseId + " "));
  const failedRuns = runs.filter((run) => run.status !== "passed");

  if (runs.length === 0) {
    return { passed: false, runs: 0, actual: "ไม่พบผลรัน (เทสไม่ได้ถูกรัน)" };
  }
  if (failedRuns.length > 0) {
    const firstMessage = stripColors(failedRuns[0].failureMessages.join("\n")).split("\n").slice(0, 6).join("\n");
    return { passed: false, runs: runs.length, actual: firstMessage };
  }
  if (runs.length > 1) {
    return { passed: true, runs: runs.length, actual: `ตรงตาม assertion ทุกค่า (${runs.length} ค่า)` };
  }
  return { passed: true, runs: 1, actual: "ตรงตาม assertion ในการรันชุดทดสอบจริง" };
}

// ข้อความ error ของ Jest มีรหัสสีของ terminal ปนมา เช่น "\u001b[31m" → ตัดทิ้ง
const TERMINAL_COLOR = /\u001b\[[0-9;]*m/g;
function stripColors(text) {
  return text.replace(TERMINAL_COLOR, "");
}

for (const testCase of cases) {
  testCase.result = resultOf(testCase.id);
}

// เรียงลำดับ: UC ที่ตรวจเลขแล้ว (เรียงเลข UC) → UC ที่ยังไม่ได้ตรวจเลข → Additional Test
//   "UC 11" → 11 · "UC ?" → 999
function ucNumber(ref) {
  const number = Number(ref.replace("UC", "").trim());
  if (Number.isNaN(number)) return 999;
  return number;
}

function sortGroup(testCase) {
  if (testCase.id.startsWith("TC-ADD-")) return 3;
  if (!testCase.verified) return 2;
  return 1;
}

cases.sort((first, second) => {
  if (sortGroup(first) !== sortGroup(second)) return sortGroup(first) - sortGroup(second);
  if (ucNumber(first.ref) !== ucNumber(second.ref)) return ucNumber(first.ref) - ucNumber(second.ref);
  return first.id.localeCompare(second.id);
});

const mainCases = cases.filter((testCase) => !testCase.id.startsWith("TC-ADD-"));
const additionalCases = cases.filter((testCase) => testCase.id.startsWith("TC-ADD-"));

// ============================================================
// บล็อก 3: ตัวเลขสรุป
// ============================================================
const totalCases = cases.length;
const passedCases = cases.filter((testCase) => testCase.result.passed).length;
const failedCases = totalCases - passedCases;
const passRate = totalCases === 0 ? 0 : (passedCases / totalCases) * 100;
const jestRuns = jestResults.numTotalTests; // นับค่าที่ลองซ้ำแยกกัน เลยมากกว่าจำนวนเทสเคส
const uncheckedRefs = cases.filter((testCase) => !testCase.verified).length;

// จำนวนเทสเคสต่อหมวด เช่น { "Validation": 20, "Security": 9 }
const categoryCounts = {};
for (const testCase of cases) {
  categoryCounts[testCase.category] = (categoryCounts[testCase.category] ?? 0) + 1;
}

// จำนวนเทสเคสต่อ UC (ไม่นับ Additional) เช่น { "UC 11": 12, "UC 12": 38 }
const refCounts = {};
for (const testCase of mainCases) {
  refCounts[testCase.ref] = (refCounts[testCase.ref] ?? 0) + 1;
}

// ============================================================
// บล็อก 4: เขียน HTML
// ============================================================
// กันข้อความในเทส (เช่น "<", "&") ทำให้หน้าเว็บเพี้ยน
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ["POST ...", "ตรวจ status"] → "1) POST ...<br>2) ตรวจ status"
function stepsHtml(steps) {
  const numbered = steps.map((step, index) => `${index + 1}) ${escapeHtml(step)}`);
  return numbered.join("<br>");
}

function refHtml(testCase) {
  if (!testCase.verified) {
    return `<span class="ref-warn">${escapeHtml(testCase.ref)}<br><small>ตรวจเลข UC</small></span>`;
  }
  return escapeHtml(testCase.ref);
}

function badgeHtml(result) {
  if (result.passed) return '<span class="badge pass">ผ่าน</span>';
  return '<span class="badge fail">ไม่ผ่าน</span>';
}

function rowHtml(testCase, index) {
  const actualClass = testCase.result.passed ? "" : ' class="actual-fail"';
  return `
      <tr>
        <td class="num">${index + 1}</td>
        <td><span class="tc-id">${escapeHtml(testCase.id)}</span><div class="file">${escapeHtml(testCase.file)}</div></td>
        <td>${refHtml(testCase)}</td>
        <td>${escapeHtml(testCase.category)}</td>
        <td>${escapeHtml(testCase.scenario)}</td>
        <td>${escapeHtml(testCase.prerequisites)}</td>
        <td>${escapeHtml(testCase.data)}</td>
        <td>${stepsHtml(testCase.steps)}</td>
        <td>${escapeHtml(testCase.expected)}</td>
        <td${actualClass}>${escapeHtml(testCase.result.actual).replaceAll("\n", "<br>")}</td>
        <td class="center">${badgeHtml(testCase.result)}</td>
      </tr>`;
}

function tableHtml(tableCases) {
  const rows = tableCases.map((testCase, index) => rowHtml(testCase, index));
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>ลำดับ</th><th>Test Case ID</th><th>Requirement Reference</th><th>Category</th>
            <th>Scenario</th><th>Prerequisites</th><th>Test Data</th><th>Test Steps</th>
            <th>Expected Results</th><th>Actual Results</th><th>ผล</th>
          </tr>
        </thead>
        <tbody>${rows.join("")}
        </tbody>
      </table>
    </div>`;
}

// { "Validation": 20 } → "<li><b>Validation:</b> 20 เทสเคส</li>"
function countListHtml(counts) {
  const items = Object.entries(counts).map(([name, count]) => `<li><b>${escapeHtml(name)}:</b> ${count} เทสเคส</li>`);
  return items.join("\n          ");
}

const failedList = cases.filter((testCase) => !testCase.result.passed).map((testCase) => testCase.id);
const failedText = failedList.length === 0 ? "ไม่มี" : failedList.join(", ");
const runDate = new Date().toLocaleString("th-TH", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bangkok" });

const uncheckedNote = uncheckedRefs === 0
  ? ""
  : `<div class="note warn">มี ${uncheckedRefs} เทสเคสที่ยังไม่ได้เทียบเลข UC กับเล่ม (ช่อง Requirement Reference สีเหลือง) แก้ได้ที่ตัวแปรกลุ่มบนสุดของไฟล์เทสนั้น</div>`;

const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>รายงานผลการทดสอบระบบ</title>
  <style>
    :root { --ink: #1f2937; --muted: #6b7280; --line: #e5e7eb; --navy: #1e293b; --blue: #2563eb; --green: #15803d; --red: #b91c1c; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Sarabun", "Noto Sans Thai", "Segoe UI", Tahoma, sans-serif; color: var(--ink); background: #f8fafc; font-size: 14px; line-height: 1.55; }
    header { background: linear-gradient(135deg, #1e293b, #334155); color: #fff; padding: 28px 40px 56px; }
    header h1 { margin: 0; font-size: 28px; }
    header p { margin: 4px 0 0; color: #cbd5e1; font-size: 13px; }
    main { max-width: 1400px; margin: -36px auto 40px; padding: 0 24px; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
    .card { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 14px 18px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
    .card .value { font-size: 26px; font-weight: 700; }
    .card .label { color: var(--muted); font-size: 12px; }
    .card .value.green { color: var(--green); }
    .card .value.red { color: var(--red); }
    h2 { font-size: 18px; margin: 32px 0 10px; }
    h2.section { border-left: 4px solid var(--blue); padding-left: 10px; }
    .box { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 16px 20px; }
    .box ul { margin: 6px 0; padding-left: 20px; }
    .note { background: #eff6ff; border-left: 4px solid var(--blue); padding: 10px 14px; border-radius: 6px; margin: 10px 0; }
    .note.warn { background: #fefce8; border-left-color: #ca8a04; }
    code { background: #f1f5f9; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
    .table-wrap { overflow-x: auto; background: #fff; border: 1px solid var(--line); border-radius: 10px; }
    table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
    th { background: #e8eef7; text-align: left; padding: 8px; white-space: nowrap; position: sticky; top: 0; }
    td { border-top: 1px solid var(--line); padding: 8px; vertical-align: top; }
    td.num, td.center { text-align: center; }
    .tc-id { background: #e0e7ff; color: #3730a3; padding: 2px 6px; border-radius: 4px; font-family: Consolas, monospace; white-space: nowrap; }
    .file { color: var(--muted); font-size: 11px; margin-top: 4px; }
    .ref-warn { background: #fef9c3; padding: 2px 6px; border-radius: 4px; display: inline-block; }
    .badge { padding: 3px 10px; border-radius: 999px; font-weight: 600; white-space: nowrap; }
    .badge.pass { background: #dcfce7; color: var(--green); }
    .badge.fail { background: #fee2e2; color: var(--red); }
    .actual-fail { color: var(--red); font-family: Consolas, monospace; font-size: 11.5px; }
    .summary div { margin: 4px 0; }
    @media print { header { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .table-wrap { overflow: visible; } }
  </style>
</head>
<body>
  <header>
    <h1>การทดสอบระบบ</h1>
    <p>รายงานผลการทดสอบระบบ CurtainShop · รันเมื่อ ${escapeHtml(runDate)}</p>
  </header>
  <main>
    <div class="cards">
      <div class="card"><div class="value">${totalCases}</div><div class="label">Automated Test Cases ทั้งหมด</div></div>
      <div class="card"><div class="value green">${passedCases}</div><div class="label">ผ่าน (Passed)</div></div>
      <div class="card"><div class="value ${failedCases > 0 ? "red" : ""}">${failedCases}</div><div class="label">ไม่ผ่าน (Failed / Error)</div></div>
      <div class="card"><div class="value">${passRate.toFixed(2)}%</div><div class="label">อัตราการผ่านอัตโนมัติ</div></div>
    </div>

    <h2>ขอบเขตและวิธีทดสอบ</h2>
    <div class="box">
      <p>ทดสอบแบบ Unit / API Testing ครอบคลุม Authentication, Authorization, Validation, Error Handling, Pricing,
      การออกใบเสนอราคา และการเชื่อมต่อ FlowAccount · ไม่ต่อฐานข้อมูลจริงและไม่ยิง FlowAccount จริง
      (จำลองด้วย <code>jest.fn()</code>) แต่ใช้โค้ดคิดราคา, bcrypt และ JWT ตัวจริง</p>
      <p><b>เครื่องมือ:</b> Jest (next/jest), TypeScript, Node.js ${escapeHtml(process.version)}</p>
      <p><b>คำสั่งที่ใช้:</b> <code>${RUN_COMMAND}</code></p>
      <div class="note">ผลจากการรัน: Jest รัน ${jestRuns} เทส (นับค่าที่ลองซ้ำในเทสเคสเดียวกันแยกกัน) ใน ${seconds} วินาที —
      ผ่าน ${jestResults.numPassedTests}, ไม่ผ่าน ${jestResults.numFailedTests} · รวมเป็น ${totalCases} เทสเคส</div>
      ${uncheckedNote}
    </div>

    <h2>Coverage Overview</h2>
    <div class="box">
      <b>แยกตาม Use Case</b>
      <ul>
          ${countListHtml(refCounts)}
          <li><b>Additional Test (ไม่มี UC รองรับ):</b> ${additionalCases.length} เทสเคส</li>
      </ul>
      <b>แยกตามหมวด</b>
      <ul>
          ${countListHtml(categoryCounts)}
      </ul>
    </div>

    <h2 class="section">Test Cases</h2>
    <div class="note">เรียงกรณีทดสอบตาม Use Case ในเล่ม กรณีที่ไม่มี UC รองรับจัดไว้ในตาราง Additional Test ด้านล่าง</div>
    ${tableHtml(mainCases)}

    <h2 class="section">Additional Tests</h2>
    <div class="note">Additional Test คือกรณีที่ไม่มี Use Case รองรับโดยตรง เช่น session, การออกจากระบบ, การกันสิทธิ์ และการแบ่งหน้า
    เคสเหล่านี้ไม่นับเป็น coverage ของ Use Case</div>
    ${tableHtml(additionalCases)}

    <h2>สรุปผลรวม</h2>
    <div class="box summary">
      <div><b>Automated Test Cases:</b> ${totalCases}</div>
      <div><b>ผ่าน:</b> ${passedCases}</div>
      <div><b>ไม่ผ่าน:</b> ${failedCases}</div>
      <div><b>อัตราการผ่าน:</b> ${passRate.toFixed(2)}%</div>
      <div><b>รายการที่ไม่ผ่าน:</b> ${escapeHtml(failedText)}</div>
    </div>
  </main>
</body>
</html>
`;

fs.writeFileSync(HTML_FILE, html);
console.log(`\nเขียนรายงานแล้ว: ${HTML_FILE} (${passedCases}/${totalCases} เทสเคสผ่าน)`);
