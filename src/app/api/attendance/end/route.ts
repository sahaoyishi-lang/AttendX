import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import {
  endAttendanceSchema,
  liveSessionKey,
  usedDevicesKey,
} from "@/lib/attendance/validation";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Only teachers can end attendance sessions." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = endAttendanceSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid session ID." },
        { status: 400 }
      );
    }

    const { session_id } = parsed.data;

    const { data: sessionRow } = await supabase
      .from("class_sessions")
      .select("id, classroom_id, status, classrooms!inner(teacher_id)")
      .eq("id", session_id)
      .maybeSingle();

    const classroomObj = Array.isArray(sessionRow?.classrooms)
      ? sessionRow.classrooms[0]
      : sessionRow?.classrooms;

    if (!sessionRow || classroomObj?.teacher_id !== user.id) {
      return NextResponse.json(
        { error: "Attendance session not found for this teacher." },
        { status: 404 }
      );
    }

    if (sessionRow.status !== "COMPLETED") {
      const { error: completeError } = await supabase
        .from("class_sessions")
        .update({ status: "COMPLETED" })
        .eq("id", session_id);

      if (completeError) {
        return NextResponse.json(
          { error: "Failed to mark session as completed." },
          { status: 500 }
        );
      }
    }

    const [{ data: approvedStudents }, { data: existingRecords }] =
      await Promise.all([
        supabase
          .from("classroom_enrollments")
          .select("student_id")
          .eq("classroom_id", sessionRow.classroom_id)
          .eq("status", "APPROVED"),
        supabase
          .from("attendance_records")
          .select("student_id, status")
          .eq("session_id", session_id),
      ]);

    const presentOrRecordedIds = new Set(
      (existingRecords ?? []).map((r) => r.student_id)
    );

    const absentRows = (approvedStudents ?? [])
      .filter((s) => !presentOrRecordedIds.has(s.student_id))
      .map((s) => ({
        session_id,
        student_id: s.student_id,
        status: 0,
      }));

    if (absentRows.length > 0) {
      const { error: absentInsertError } = await supabase
        .from("attendance_records")
        .insert(absentRows);

      if (absentInsertError) {
        return NextResponse.json(
          { error: "Failed to finalize absentee records." },
          { status: 500 }
        );
      }
    }

    const redis = getRedis();
    await redis.del(liveSessionKey(session_id), usedDevicesKey(session_id));

    return NextResponse.json({
      success: true,
      session_id,
      status: "COMPLETED",
      marked_absent_count: absentRows.length,
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error ending attendance session." },
      { status: 500 }
    );
  }
}
