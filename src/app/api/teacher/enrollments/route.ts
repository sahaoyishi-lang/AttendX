import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { teacherEnrollmentActionSchema } from "@/lib/classrooms/validation";

export async function GET(request: Request) {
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
        { error: "Teacher privileges required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status")?.toUpperCase();

    const { data: teacherClassrooms, error: classroomsError } = await supabase
      .from("classrooms")
      .select("id, classroom_code, subject_code, subject_name")
      .eq("teacher_id", user.id);

    if (classroomsError) {
      return NextResponse.json(
        { error: "Failed to load teacher classrooms." },
        { status: 500 }
      );
    }

    if (!teacherClassrooms || teacherClassrooms.length === 0) {
      return NextResponse.json({ enrollments: [] });
    }

    const classroomIds = teacherClassrooms.map((c) => c.id);
    let query = supabase
      .from("classroom_enrollments")
      .select("classroom_id, student_id, status, requested_at")
      .in("classroom_id", classroomIds)
      .order("requested_at", { ascending: false });

    if (
      statusFilter === "PENDING" ||
      statusFilter === "APPROVED" ||
      statusFilter === "REJECTED"
    ) {
      query = query.eq("status", statusFilter);
    }

    const { data: enrollments, error: enrollError } = await query;

    if (enrollError) {
      return NextResponse.json(
        { error: enrollError.message || "Failed to load enrollments." },
        { status: 500 }
      );
    }

    if (!enrollments || enrollments.length === 0) {
      return NextResponse.json({ enrollments: [] });
    }

    const studentIds = Array.from(
      new Set(enrollments.map((e) => e.student_id))
    );

    const [{ data: usersData }, { data: studentProfilesData }] =
      await Promise.all([
        admin
          .from("users")
          .select("id, full_name, email, phone")
          .in("id", studentIds),
        admin
          .from("student_profiles")
          .select(
            "user_id, class_roll_no, registration_no, admit_card_no, academic_year, semester_term, stream_name"
          )
          .in("user_id", studentIds),
      ]);

    const classroomMap = new Map(teacherClassrooms.map((c) => [c.id, c]));
    const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));
    const studentProfileMap = new Map(
      (studentProfilesData ?? []).map((sp) => [sp.user_id, sp])
    );

    const enriched = enrollments.map((e) => ({
      classroom_id: e.classroom_id,
      student_id: e.student_id,
      status: e.status,
      requested_at: e.requested_at,
      classroom: classroomMap.get(e.classroom_id) ?? null,
      student: userMap.get(e.student_id) ?? null,
      student_profile: studentProfileMap.get(e.student_id) ?? null,
    }));

    return NextResponse.json({ enrollments: enriched });
  } catch (error) {
    console.error("GET /api/teacher/enrollments error:", error);
    return NextResponse.json(
      { error: "Unexpected error loading enrollment requests." },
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

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Teacher privileges required." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = teacherEnrollmentActionSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }

    const { classroomId, studentId, status } = parsed.data;

    const { data: classroom } = await supabase
      .from("classrooms")
      .select("id")
      .eq("id", classroomId)
      .eq("teacher_id", user.id)
      .maybeSingle();

    if (!classroom) {
      return NextResponse.json(
        { error: "Classroom not found for this teacher." },
        { status: 404 }
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from("classroom_enrollments")
      .update({ status })
      .eq("classroom_id", classroomId)
      .eq("student_id", studentId)
      .select("classroom_id, student_id, status")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: updateError.message || "Failed to update enrollment." },
        { status: 400 }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { error: "Enrollment request not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      enrollment: updated,
      message:
        status === "APPROVED"
          ? "Student approved for this classroom."
          : "Student request rejected.",
    });
  } catch (error) {
    console.error("PATCH /api/teacher/enrollments error:", error);
    return NextResponse.json(
      { error: "Unexpected error updating enrollment." },
      { status: 500 }
    );
  }
}
