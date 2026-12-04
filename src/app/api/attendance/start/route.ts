import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import {
  LIVE_SESSION_TTL_SECONDS,
  liveSessionKey,
  startAttendanceSchema,
  type LiveSessionCache,
} from "@/lib/attendance/validation";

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
        { error: "Only teachers can start attendance sessions." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = startAttendanceSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid session start parameters.",
        },
        { status: 400 }
      );
    }

    const { classroom_id, teacher_lat, teacher_lng } = parsed.data;

    const { data: classroom } = await supabase
      .from("classrooms")
      .select("id, is_active")
      .eq("id", classroom_id)
      .eq("teacher_id", user.id)
      .maybeSingle();

    if (!classroom) {
      return NextResponse.json(
        { error: "Classroom not found for this teacher." },
        { status: 404 }
      );
    }

    if (!classroom.is_active) {
      return NextResponse.json(
        {
          error:
            "This classroom is pending HoD approval and cannot start live attendance yet.",
        },
        { status: 403 }
      );
    }

    const { data: sessionRow, error: sessionError } = await supabase
      .from("class_sessions")
      .insert({
        classroom_id,
        status: "LIVE",
      })
      .select("id, classroom_id, session_date, start_time, status")
      .single();

    if (sessionError || !sessionRow) {
      return NextResponse.json(
        { error: sessionError?.message || "Failed to create class session." },
        { status: 500 }
      );
    }

    const secretSeed = crypto.randomBytes(32).toString("hex");
    const cacheValue: LiveSessionCache = {
      classroom_id,
      teacher_lat,
      teacher_lng,
      secret_seed: secretSeed,
    };

    try {
      const redis = getRedis();
      await redis.set(liveSessionKey(sessionRow.id), cacheValue, {
        ex: LIVE_SESSION_TTL_SECONDS,
      });
    } catch {
      await supabase.from("class_sessions").delete().eq("id", sessionRow.id);
      return NextResponse.json(
        { error: "Failed to initialize live session in Redis." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        session_id: sessionRow.id,
        classroom_id: sessionRow.classroom_id,
        expires_in_seconds: LIVE_SESSION_TTL_SECONDS,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unexpected error starting attendance session." },
      { status: 500 }
    );
  }
}
