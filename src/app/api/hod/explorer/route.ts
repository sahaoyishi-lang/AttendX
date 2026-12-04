import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveHodDepartment } from "@/lib/hod/auth";
import { buildClassroomAttendanceMatrix } from "@/lib/attendance/matrix";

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

    const hodCheck = await resolveHodDepartment(supabase, user.id);
    if (!hodCheck.departmentId) {
      return NextResponse.json(
        { error: hodCheck.error?.message ?? "Forbidden." },
        { status: hodCheck.error?.status ?? 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const classroomId = searchParams.get("classroomId") ?? "";
    const studentId = searchParams.get("studentId") ?? "ALL";

    if (!classroomId) {
      return NextResponse.json(
        { error: "classroomId query parameter is required." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: ownedClassroom } = await admin
      .from("classrooms")
      .select("id")
      .eq("id", classroomId)
      .eq("department_id", hodCheck.departmentId)
      .maybeSingle();

    if (!ownedClassroom) {
      return NextResponse.json(
        { error: "Classroom not found in your department." },
        { status: 404 }
      );
    }

    const matrix = await buildClassroomAttendanceMatrix(
      admin,
      classroomId,
      studentId
    );

    return NextResponse.json({ matrix });
  } catch {
    return NextResponse.json(
      { error: "Failed to load explorer attendance matrix." },
      { status: 500 }
    );
  }
}
