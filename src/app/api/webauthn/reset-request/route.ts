import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";

const RESET_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export const deviceResetKey = (studentId: string) =>
  `attendx:device_reset:${studentId}`;
export const teacherResetsKey = (teacherId: string) =>
  `attendx:teacher_resets:${teacherId}`;

const resetDecisionSchema = z.object({
  student_id: z.string().uuid("Invalid student ID."),
  action: z.enum(["APPROVE", "REJECT"]),
});

export async function POST() {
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

    const { data: profile } = await supabase
      .from("users")
      .select("role, full_name, email")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only students can request a device reset." },
        { status: 403 }
      );
    }

    const { data: enrollments } = await supabase
      .from("classroom_enrollments")
      .select(
        "classroom_id, classrooms!inner(id, teacher_id, department_id, subject_code)"
      )
      .eq("student_id", user.id)
      .eq("status", "APPROVED");

    const redis = getRedis();
    await redis.set(
      deviceResetKey(user.id),
      {
        student_id: user.id,
        full_name: profile.full_name,
        email: profile.email,
        requested_at: new Date().toISOString(),
      },
      { ex: RESET_TTL_SECONDS }
    );

    const teacherIds = new Set<string>();
    const admin = createAdminClient();

    for (const row of enrollments ?? []) {
      const cls = Array.isArray(row.classrooms)
        ? row.classrooms[0]
        : row.classrooms;
      if (!cls) continue;

      teacherIds.add(cls.teacher_id);
      await Promise.all([
        redis.sadd(teacherResetsKey(cls.teacher_id), user.id),
        redis.expire(teacherResetsKey(cls.teacher_id), RESET_TTL_SECONDS),
      ]);

      await admin.from("notifications").insert({
        sender_id: user.id,
        target_scope: "CLASSROOM",
        department_id: cls.department_id,
        classroom_id: cls.id,
        title: `Device Reset Request: ${profile.full_name}`,
        message: `${profile.full_name} requested a WebAuthn passkey device reset for ${cls.subject_code}.`,
      });
    }

    return NextResponse.json({
      success: true,
      notified_teachers: teacherIds.size,
      message:
        teacherIds.size > 0
          ? "Device reset request sent to your classroom teachers."
          : "Device reset request logged. Join a classroom or ask your teacher to approve.",
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to submit device reset request." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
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

    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Only teachers can approve device reset requests." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = resetDecisionSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request." },
        { status: 400 }
      );
    }

    const { student_id, action } = parsed.data;

    const { data: teacherClassroom } = await supabase
      .from("classroom_enrollments")
      .select("classroom_id, classrooms!inner(teacher_id)")
      .eq("student_id", student_id)
      .eq("status", "APPROVED")
      .eq("classrooms.teacher_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!teacherClassroom) {
      return NextResponse.json(
        { error: "This student is not enrolled in your classrooms." },
        { status: 403 }
      );
    }

    const redis = getRedis();

    if (action === "APPROVE") {
      const admin = createAdminClient();
      const { error: clearError } = await admin
        .from("users")
        .update({
          webauthn_credential_id: null,
          webauthn_public_key: null,
        })
        .eq("id", student_id);

      if (clearError) {
        return NextResponse.json(
          { error: "Failed to clear existing device passkey." },
          { status: 500 }
        );
      }
    }

    await Promise.all([
      redis.del(deviceResetKey(student_id)),
      redis.srem(teacherResetsKey(user.id), student_id),
    ]);

    return NextResponse.json({
      success: true,
      action,
      message:
        action === "APPROVE"
          ? "Device reset approved. Student can bind their new phone on next login."
          : "Device reset request dismissed.",
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error processing device reset." },
      { status: 500 }
    );
  }
}
