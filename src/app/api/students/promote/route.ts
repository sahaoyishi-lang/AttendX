import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveHodDepartment } from "@/lib/hod/auth";
import { formatAcademicYearSemester } from "@/lib/onboarding/validation";

const promoteSchema = z.object({
  student_id: z.string().uuid("Invalid student ID.").optional(),
});

function getNextSemester(
  year: number,
  sem: number
): { academic_year: number; semester_term: 1 | 2 } | null {
  if (sem === 1) {
    return { academic_year: year, semester_term: 2 };
  }
  if (year < 4) {
    return { academic_year: year + 1, semester_term: 1 };
  }
  return null;
}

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

    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || (profile.role !== "STUDENT" && profile.role !== "HOD")) {
      return NextResponse.json(
        { error: "Only Students and HoDs can promote semesters." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsed = promoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
        { status: 400 }
      );
    }

    let targetStudentId = user.id;

    if (profile.role === "HOD") {
      if (!parsed.data.student_id) {
        return NextResponse.json(
          { error: "student_id is required for HoD promotion." },
          { status: 400 }
        );
      }

      const hodCheck = await resolveHodDepartment(supabase, user.id);
      if (!hodCheck.departmentId) {
        return NextResponse.json(
          { error: hodCheck.error?.message ?? "Forbidden." },
          { status: hodCheck.error?.status ?? 403 }
        );
      }

      const { data: deptEnrollment } = await supabase
        .from("classroom_enrollments")
        .select("student_id, classrooms!inner(department_id)")
        .eq("student_id", parsed.data.student_id)
        .eq("classrooms.department_id", hodCheck.departmentId)
        .limit(1)
        .maybeSingle();

      if (!deptEnrollment) {
        return NextResponse.json(
          { error: "Student not found in your department." },
          { status: 404 }
        );
      }

      targetStudentId = parsed.data.student_id;
    }

    const admin = createAdminClient();
    const { data: sp } = await admin
      .from("student_profiles")
      .select("academic_year, semester_term")
      .eq("user_id", targetStudentId)
      .maybeSingle();

    if (!sp) {
      return NextResponse.json(
        { error: "Student academic profile not found." },
        { status: 404 }
      );
    }

    const next = getNextSemester(sp.academic_year, sp.semester_term);
    if (!next) {
      return NextResponse.json(
        { error: "Student is already in the final semester (4th Year 2nd Sem)." },
        { status: 400 }
      );
    }

    const { error: updateError } = await admin
      .from("student_profiles")
      .update({
        academic_year: next.academic_year,
        semester_term: next.semester_term,
      })
      .eq("user_id", targetStudentId);

    if (updateError) {
      return NextResponse.json(
        { error: "Failed to promote semester." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      academic_year: next.academic_year,
      semester_term: next.semester_term,
      label: formatAcademicYearSemester(next.academic_year, next.semester_term),
      message: `Promoted to ${formatAcademicYearSemester(
        next.academic_year,
        next.semester_term
      )}.`,
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error promoting semester." },
      { status: 500 }
    );
  }
}
