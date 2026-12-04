import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const overrideSchema = z.object({
  session_id: z.string().uuid("Invalid session ID."),
  student_id: z.string().uuid("Invalid student ID."),
  status: z.union([z.literal(0), z.literal(1)]),
});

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

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = overrideSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid override payload." },
        { status: 400 }
      );
    }

    const { session_id, student_id, status } = parsed.data;

    const admin = createAdminClient();
    const { data: sessionRow } = await admin
      .from("class_sessions")
      .select("id, classroom_id, classrooms!inner(teacher_id)")
      .eq("id", session_id)
      .maybeSingle();

    const classroomObj = Array.isArray(sessionRow?.classrooms)
      ? sessionRow.classrooms[0]
      : sessionRow?.classrooms;

    if (!sessionRow || classroomObj?.teacher_id !== user.id) {
      return NextResponse.json(
        { error: "Session not found for this teacher." },
        { status: 404 }
      );
    }

    const { error: upsertError } = await admin
      .from("attendance_records")
      .upsert(
        {
          session_id,
          student_id,
          status,
        },
        { onConflict: "session_id,student_id" }
      );

    if (upsertError) {
      return NextResponse.json(
        { error: upsertError.message || "Failed to override attendance." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      session_id,
      student_id,
      status,
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error overriding attendance." },
      { status: 500 }
    );
  }
}
