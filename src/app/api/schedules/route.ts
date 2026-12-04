import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const createScheduleSchema = z.object({
  classroom_id: z.string().uuid("Invalid classroom ID."),
  scheduled_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD."),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Start time must be HH:MM."),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "End time must be HH:MM.")
    .optional()
    .or(z.literal("")),
  topic: z.string().trim().max(200).optional().default(""),
});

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
        { error: "Only teachers can schedule classes." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = createScheduleSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid class schedule data.",
        },
        { status: 400 }
      );
    }

    const { classroom_id, scheduled_date, start_time, end_time, topic } =
      parsed.data;

    const { data: classroom } = await supabase
      .from("classrooms")
      .select("id, subject_code, subject_name, department_id")
      .eq("id", classroom_id)
      .eq("teacher_id", user.id)
      .maybeSingle();

    if (!classroom) {
      return NextResponse.json(
        { error: "Classroom not found for this teacher." },
        { status: 404 }
      );
    }

    const { data: schedule, error: insertError } = await supabase
      .from("class_schedules")
      .insert({
        classroom_id,
        scheduled_date,
        start_time,
        end_time: end_time ? end_time : null,
        topic: topic ? topic : null,
      })
      .select("id, classroom_id, scheduled_date, start_time, end_time, topic")
      .single();

    if (insertError || !schedule) {
      return NextResponse.json(
        { error: insertError?.message || "Failed to save class schedule." },
        { status: 400 }
      );
    }

    const timeRange = end_time
      ? `${start_time.slice(0, 5)} – ${end_time.slice(0, 5)}`
      : start_time.slice(0, 5);
    const topicSuffix = topic ? ` · Topic: ${topic}` : "";

    await supabase.from("notifications").insert({
      sender_id: user.id,
      target_scope: "CLASSROOM",
      department_id: classroom.department_id,
      classroom_id: classroom.id,
      title: `Class Scheduled: ${classroom.subject_code}`,
      message: `${classroom.subject_name} is scheduled on ${scheduled_date} at ${timeRange}${topicSuffix}.`,
    });

    return NextResponse.json(
      {
        success: true,
        schedule,
        message: "Class scheduled and enrolled students notified.",
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unexpected error scheduling class." },
      { status: 500 }
    );
  }
}
