import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { joinClassroomSchema } from "@/lib/classrooms/validation";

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

    if (!profile || profile.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only students can join classrooms." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = joinClassroomSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid Classroom ID code.",
        },
        { status: 400 }
      );
    }

    const { classroomCode } = parsed.data;

    const { data: classroom, error: classroomError } = await supabase
      .from("classrooms")
      .select("id, classroom_code, subject_code, subject_name, is_active")
      .eq("classroom_code", classroomCode)
      .eq("is_active", true)
      .maybeSingle();

    if (classroomError) {
      return NextResponse.json(
        { error: "Failed to look up classroom." },
        { status: 500 }
      );
    }

    if (!classroom) {
      return NextResponse.json(
        {
          error:
            "No active classroom found with that 8-digit Classroom ID code.",
        },
        { status: 404 }
      );
    }

    const { data: existingEnrollment } = await supabase
      .from("classroom_enrollments")
      .select("status")
      .eq("classroom_id", classroom.id)
      .eq("student_id", user.id)
      .maybeSingle();

    if (existingEnrollment) {
      if (existingEnrollment.status === "APPROVED") {
        return NextResponse.json(
          { error: "You are already enrolled in this classroom." },
          { status: 409 }
        );
      }
      if (existingEnrollment.status === "PENDING") {
        return NextResponse.json(
          { error: "Your join request is already pending teacher approval." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Your join request for this classroom was rejected." },
        { status: 403 }
      );
    }

    const { error: insertError } = await supabase
      .from("classroom_enrollments")
      .insert({
        classroom_id: classroom.id,
        student_id: user.id,
        status: "PENDING",
      });

    if (insertError) {
      return NextResponse.json(
        { error: insertError.message || "Failed to submit join request." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        status: "PENDING",
        classroom: {
          id: classroom.id,
          classroom_code: classroom.classroom_code,
          subject_code: classroom.subject_code,
          subject_name: classroom.subject_name,
        },
        message: `Join request sent for ${classroom.subject_code} (${classroom.subject_name}). Waiting for teacher approval.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/classrooms/join error:", error);
    return NextResponse.json(
      { error: "Unexpected error joining classroom." },
      { status: 500 }
    );
  }
}
