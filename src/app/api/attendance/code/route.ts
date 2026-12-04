import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getCodeWindowInfo } from "@/lib/security/hmacCode";
import {
  liveSessionKey,
  type LiveSessionCache,
} from "@/lib/attendance/validation";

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

    const { searchParams } = new URL(request.url);
    const sessionId = (searchParams.get("session_id") ?? "").trim();

    if (!sessionId) {
      return NextResponse.json(
        { error: "session_id query parameter is required." },
        { status: 400 }
      );
    }

    const redis = getRedis();
    const liveSession = await redis.get<LiveSessionCache>(
      liveSessionKey(sessionId)
    );

    if (!liveSession) {
      return NextResponse.json(
        { error: "Live session not found or expired." },
        { status: 404 }
      );
    }

    const admin = createAdminClient();
    const { data: classroom } = await admin
      .from("classrooms")
      .select("id")
      .eq("id", liveSession.classroom_id)
      .eq("teacher_id", user.id)
      .maybeSingle();

    if (!classroom) {
      return NextResponse.json(
        { error: "Only the session teacher can poll attendance codes." },
        { status: 403 }
      );
    }

    const { code, secondsRemaining } = getCodeWindowInfo(
      liveSession.secret_seed
    );

    const { count: presentCount } = await admin
      .from("attendance_records")
      .select("student_id", { count: "exact", head: true })
      .eq("session_id", sessionId)
      .eq("status", 1);

    const qrPayload = JSON.stringify({
      app: "attendx",
      sid: sessionId,
      code,
    });

    return NextResponse.json({
      session_id: sessionId,
      code,
      qr_payload: qrPayload,
      seconds_remaining: secondsRemaining,
      present_count: presentCount ?? 0,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to generate rotating attendance code." },
      { status: 500 }
    );
  }
}
