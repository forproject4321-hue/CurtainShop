// POST /api/admin/jobs/{job_id}/status   แอดมินเปลี่ยนสถานะงาน
//   หน้าที่เรียก: app/admin/jobs/JobStatusControl.tsx
//   body: { nextStatus: "in_progress" } หรือ { nextStatus: "completed" }
//   pending → in_progress → completed · ส่ง LINE แจ้งลูกค้า
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {  canTransition, job as jobFlow } from "@/lib/status-rules";
import { notifyJobStatus } from "@/lib/line";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  // บล็อก 1: ต้อง login เป็นแอดมิน → 401
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });

  // บล็อก 2: อ่าน id + สถานะใหม่ → 404 / 400
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "ไม่พบงาน" }, { status: 404 });
  const body = await req.json().catch(() => null); // ส่งมาไม่ใช่ JSON = null
  const nextStatus = String(body?.nextStatus ?? "");
  // closed ก็ไม่รับ: ปิดงานได้หลังออกใบเสร็จงวดคงเหลือเท่านั้น
  if (nextStatus !== "in_progress" && nextStatus !== "completed") {
    return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
  }

  try {
    // บล็อก 3: หางาน + เช็กสถานะ → 404 / 409
    const jobs = await prisma.job.findUnique({ where: { job_id: Number(id) } });
    if (!jobs) return NextResponse.json({ error: "ไม่พบงาน" }, { status: 404 });
    if (!canTransition(jobFlow, jobs.status, nextStatus)) {
      return NextResponse.json({ error: "งานนี้เปลี่ยนเป็นสถานะนี้ไม่ได้" }, { status: 409 });
    }

    // บล็อก 4: เปลี่ยนสถานะ + เก็บเวลาเริ่ม / เวลาเสร็จ (แดชบอร์ดใช้คิดเวลาติดตั้ง)
    if (nextStatus === "in_progress") {
      await prisma.job.update({
        where: { job_id: jobs.job_id },
        data: { status: nextStatus, started_at: new Date() },
      });
    } else {
      await prisma.job.update({
        where: { job_id: jobs.job_id },
        data: { status: nextStatus, completed_at: new Date() },
      });
    }

    // ส่ง LINE แจ้งสถานะใหม่ให้ลูกค้า
        await notifyJobStatus(jobs.job_id);
    return NextResponse.json({ status: nextStatus });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}