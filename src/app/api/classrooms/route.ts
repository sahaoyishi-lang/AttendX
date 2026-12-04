import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { createClassroomSchema } from "@/lib/classrooms/validation";
import { computeNormalizedSlug } from "@/lib/onboarding/validation";
import { generateAlphanumericCode } from "@/lib/security/codeGen";

export async function GET() {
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

    if (!profile) {
      return NextResponse.json(
        { error: "Complete onboarding first." },
        { status: 403 }
      );
    }

    if (profile.role === "TEACHER") {
      const { data: classrooms, error } = await supabase
        .from("classrooms")
        .select(
          `
          id,
          classroom_code,
          stream_name,
          academic_year,
          semester_term,
          subject_code,
          subject_name,
          min_attendance_pct,
          is_active,
          created_at,
          departments (
            id,
            dept_code,
            college_name,
            university_name,
            department_name
          )
        `
        )
        .eq("teacher_id", user.id)
        .order("created_at", { ascending: false });

      if (error) {
        return NextResponse.json(
          { error: error.message || "Failed to load classrooms." },
          { status: 500 }
        );
      }

      return NextResponse.json({ classrooms: classrooms ?? [] });
    }

    if (profile.role === "STUDENT") {
      const { data: enrollments, error } = await supabase
        .from("classroom_enrollments")
        .select(
          `
          status,
          requested_at,
          classrooms (
            id,
            classroom_code,
            stream_name,
            academic_year,
            semester_term,
            subject_code,
            subject_name,
            min_attendance_pct,
            is_active,
            departments (
              college_name,
              university_name,
              department_name
            )
          )
        `
        )
        .eq("student_id", user.id)
        .order("requested_at", { ascending: false });

      if (error) {
        return NextResponse.json(
          { error: error.message || "Failed to load enrollments." },
          { status: 500 }
        );
      }

      return NextResponse.json({ enrollments: enrollments ?? [] });
    }

    return NextResponse.json({ classrooms: [] });
  } catch (error) {
    console.error("GET /api/classrooms error:", error);
    return NextResponse.json(
      { error: "Unexpected error loading classrooms." },
      { status: 500 }
    );
  }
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

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Only teachers can create classrooms." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = createClassroomSchema.safeParse(rawBody);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Invalid classroom details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Resolve department by 8-digit deptCode OR normalized_slug fallback
    let departmentQuery = supabase
      .from("departments")
      .select("id, dept_code, hod_id, college_name, university_name, department_name");

    if (data.deptCode && data.deptCode.length === 8) {
      departmentQuery = departmentQuery.eq("dept_code", data.deptCode);
    } else {
      const slug = computeNormalizedSlug(
        data.collegeName,
        data.universityName,
        data.departmentName
      );
      departmentQuery = departmentQuery.eq("normalized_slug", slug);
    }

    const { data: department, error: deptError } =
      await departmentQuery.maybeSingle();

    if (deptError) {
      return NextResponse.json(
        { error: "Failed to resolve target department." },
        { status: 500 }
      );
    }

    if (!department) {
      return NextResponse.json(
        {
          error:
            "No registered department found matching those details. Ask your HoD for their 8-digit Department ID code or verify College, University, and Department names.",
        },
        { status: 404 }
      );
    }

    // Check teacher authorization in this department
    const { data: deptTeacher, error: linkError } = await supabase
      .from("department_teachers")
      .select("status")
      .eq("department_id", department.id)
      .eq("teacher_id", user.id)
      .maybeSingle();

    if (linkError) {
      return NextResponse.json(
        { error: "Failed to verify department authorization." },
        { status: 500 }
      );
    }

    if (deptTeacher?.status === "REVOKED") {
      return NextResponse.json(
        {
          error:
            "Your authorization to create classrooms in this department has been revoked by the HoD.",
        },
        { status: 403 }
      );
    }

    const isFirstTimeInDept = !deptTeacher;
    const isApproved = deptTeacher?.status === "APPROVED";

    if (isFirstTimeInDept) {
      const { error: insertLinkError } = await supabase
        .from("department_teachers")
        .insert({
          department_id: department.id,
          teacher_id: user.id,
          status: "PENDING",
        });

      if (insertLinkError) {
        return NextResponse.json(
          {
            error:
              insertLinkError.message ||
              "Failed to submit department approval request.",
          },
          { status: 400 }
        );
      }
    }

    const streamName =
      data.streamOption === "SAME_AS_DEPARTMENT"
        ? department.department_name
        : data.customStreamName.trim();

    let createdClassroom: {
      id: string;
      classroom_code: string;
      is_active: boolean;
    } | null = null;
    let insertError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const classroomCode = generateAlphanumericCode(8);
      const { data: inserted, error } = await supabase
        .from("classrooms")
        .insert({
          classroom_code: classroomCode,
          department_id: department.id,
          teacher_id: user.id,
          stream_name: streamName,
          academic_year: data.academicYear,
          semester_term: data.semesterTerm,
          subject_code: data.subjectCode,
          subject_name: data.subjectName,
          is_active: isApproved,
        })
        .select("id, classroom_code, is_active")
        .single();

      if (!error && inserted) {
        createdClassroom = inserted;
        insertError = null;
        break;
      }

      insertError = error;
      if (error?.code !== "23505") {
        break;
      }
    }

    if (insertError || !createdClassroom) {
      return NextResponse.json(
        { error: insertError?.message || "Failed to create classroom." },
        { status: 400 }
      );
    }

    // Trigger HoD approval notification when teacher is first-time in department
    if (isFirstTimeInDept) {
      try {
        await createAdminClient().from("notifications").insert({
          sender_id: user.id,
          target_scope: "DEPARTMENT",
          department_id: department.id,
          title: "New Faculty Approval Request",
          message: `${profile.full_name} requested approval to create ${data.subjectCode} (${data.subjectName}) in ${department.department_name}.`,
        });
      } catch (notifyErr) {
        console.error("HoD notification insert failed:", notifyErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        classroom: createdClassroom,
        approvalStatus: isApproved ? "APPROVED" : "PENDING",
        message: isApproved
          ? "Classroom created and activated immediately."
          : "Classroom created! Waiting for HoD approval to activate.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/classrooms error:", error);
    return NextResponse.json(
      { error: "Unexpected error creating classroom." },
      { status: 500 }
    );
  }
}
