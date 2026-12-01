import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { buildClassroomAttendanceMatrix } from "@/lib/attendance/matrix";

const updateThresholdSchema = z.object({
  min_attendance_pct: z.number().min(0).max(100),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id: classroomId } = await context.params;
    const matrix = await buildClassroomAttendanceMatrix(supabase, classroomId);

    if (!matrix) {
      return NextResponse.json(
        { error: "Classroom not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ matrix });
  } catch {
    return NextResponse.json(
      { error: "Failed to load classroom attendance." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id: classroomId } = await context.params;
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = updateThresholdSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Minimum attendance percentage must be between 0 and 100.",
        },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabase
      .from("classrooms")
      .update({
        min_attendance_pct: Number(parsed.data.min_attendance_pct.toFixed(2)),
      })
      .eq("id", classroomId)
      .eq("teacher_id", user.id)
      .select("id, min_attendance_pct")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message || "Failed to update threshold." },
        { status: 400 }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { error: "Classroom not found for this teacher." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      min_attendance_pct: Number(updated.min_attendance_pct),
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error updating threshold." },
      { status: 500 }
    );
  }
}
