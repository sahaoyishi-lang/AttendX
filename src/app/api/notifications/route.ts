import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveHodDepartment } from "@/lib/hod/auth";

const createNotificationSchema = z.object({
  target_scope: z.enum(["DEPARTMENT", "STREAM", "CLASSROOM"]),
  stream_name: z.string().trim().max(120).optional().default(""),
  classroom_id: z.string().uuid("Invalid classroom ID.").optional(),
  title: z.string().trim().min(1, "Title is required.").max(150),
  message: z.string().trim().min(1, "Message is required.").max(2000),
});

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

    const { data: notifications, error } = await supabase
      .from("notifications")
      .select(
        "id, target_scope, stream_name, classroom_id, title, message, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      return NextResponse.json(
        { error: error.message || "Failed to load notifications." },
        { status: 500 }
      );
    }

    return NextResponse.json({ notifications: notifications ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error loading notifications." },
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
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || (profile.role !== "TEACHER" && profile.role !== "HOD")) {
      return NextResponse.json(
        { error: "Only HoDs and Teachers can broadcast notifications." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = createNotificationSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid notification payload.",
        },
        { status: 400 }
      );
    }

    const { target_scope, stream_name, classroom_id, title, message } =
      parsed.data;

    if (profile.role === "TEACHER") {
      if (target_scope !== "CLASSROOM" || !classroom_id) {
        return NextResponse.json(
          { error: "Teachers can only broadcast to a specific classroom." },
          { status: 403 }
        );
      }

      const { data: classroom } = await supabase
        .from("classrooms")
        .select("id, department_id")
        .eq("id", classroom_id)
        .eq("teacher_id", user.id)
        .maybeSingle();

      if (!classroom) {
        return NextResponse.json(
          { error: "Classroom not found for this teacher." },
          { status: 404 }
        );
      }

      const { data: inserted, error: insertError } = await supabase
        .from("notifications")
        .insert({
          sender_id: user.id,
          target_scope: "CLASSROOM",
          department_id: classroom.department_id,
          classroom_id: classroom.id,
          title,
          message,
        })
        .select("id, title, message, created_at")
        .single();

      if (insertError) {
        return NextResponse.json(
          { error: insertError.message || "Failed to send notification." },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { success: true, notification: inserted },
        { status: 201 }
      );
    }

    // HOD
    const hodCheck = await resolveHodDepartment(supabase, user.id);
    if (!hodCheck.departmentId) {
      return NextResponse.json(
        { error: hodCheck.error?.message ?? "Forbidden." },
        { status: hodCheck.error?.status ?? 403 }
      );
    }

    if (target_scope === "STREAM" && !stream_name) {
      return NextResponse.json(
        { error: "Stream name is required for stream-scoped notifications." },
        { status: 400 }
      );
    }

    if (target_scope === "CLASSROOM") {
      if (!classroom_id) {
        return NextResponse.json(
          { error: "Classroom ID is required for classroom-scoped broadcasts." },
          { status: 400 }
        );
      }

      const { data: classroom } = await supabase
        .from("classrooms")
        .select("id")
        .eq("id", classroom_id)
        .eq("department_id", hodCheck.departmentId)
        .maybeSingle();

      if (!classroom) {
        return NextResponse.json(
          { error: "Classroom not found in your department." },
          { status: 404 }
        );
      }
    }

    const { data: inserted, error: insertError } = await supabase
      .from("notifications")
      .insert({
        sender_id: user.id,
        target_scope,
        department_id: hodCheck.departmentId,
        stream_name: target_scope === "STREAM" ? stream_name : null,
        classroom_id: target_scope === "CLASSROOM" ? classroom_id : null,
        title,
        message,
      })
      .select("id, title, message, created_at")
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: insertError.message || "Failed to broadcast notification." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: true, notification: inserted },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unexpected error sending notification." },
      { status: 500 }
    );
  }
}
