import { NextResponse } from "next/server";
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getWebAuthnConfig } from "@/lib/webauthn/config";
import { verifyHmacCode } from "@/lib/security/hmacCode";
import { isWithinGeofence } from "@/lib/security/geofence";
import {
  LIVE_SESSION_TTL_SECONDS,
  liveSessionKey,
  markAttendanceSchema,
  usedDevicesKey,
  webauthnAuthKey,
  type LiveSessionCache,
} from "@/lib/attendance/validation";

async function resolveSessionIdByCode(
  studentId: string,
  code: string
): Promise<string | null> {
  const supabase = await createClient();
  const redis = getRedis();

  const { data: enrollments } = await supabase
    .from("classroom_enrollments")
    .select("classroom_id")
    .eq("student_id", studentId)
    .eq("status", "APPROVED");

  const classroomIds = (enrollments ?? []).map((e) => e.classroom_id);
  if (classroomIds.length === 0) return null;

  const { data: liveSessions } = await supabase
    .from("class_sessions")
    .select("id")
    .in("classroom_id", classroomIds)
    .eq("status", "LIVE")
    .order("created_at", { ascending: false })
    .limit(10);

  for (const row of liveSessions ?? []) {
    const cached = await redis.get<LiveSessionCache>(liveSessionKey(row.id));
    if (cached && verifyHmacCode(cached.secret_seed, code)) {
      return row.id;
    }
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

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role, webauthn_credential_id, webauthn_public_key")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only students can mark attendance." },
        { status: 403 }
      );
    }

    if (!profile.webauthn_credential_id || !profile.webauthn_public_key) {
      return NextResponse.json(
        { error: "WebAuthn passkey is not bound to your account." },
        { status: 403 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = markAttendanceSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid attendance submission payload.",
        },
        { status: 400 }
      );
    }

    const {
      session_id: providedSessionId,
      code,
      student_lat,
      student_lng,
      gps_accuracy,
      hardware_hash,
      assertion,
    } = parsed.data;

    const redis = getRedis();
    const sessionId =
      providedSessionId ?? (await resolveSessionIdByCode(user.id, code));

    if (!sessionId) {
      return NextResponse.json(
        { error: "No active live session found for that attendance code." },
        { status: 404 }
      );
    }

    // 1. Redis session exists and is live
    const liveSession = await redis.get<LiveSessionCache>(
      liveSessionKey(sessionId)
    );
    if (!liveSession) {
      return NextResponse.json(
        { error: "Attendance session is not active or has expired." },
        { status: 404 }
      );
    }

    // 2. Authenticated student has status = 'APPROVED' for that exact classroom_id
    const { data: enrollment } = await supabase
      .from("classroom_enrollments")
      .select("status")
      .eq("classroom_id", liveSession.classroom_id)
      .eq("student_id", user.id)
      .maybeSingle();

    if (!enrollment || enrollment.status !== "APPROVED") {
      return NextResponse.json(
        {
          error:
            "You are not an approved student in this classroom.",
        },
        { status: 403 }
      );
    }

    // 3. 6-digit code matches current or previous 15-second HMAC window
    if (!verifyHmacCode(liveSession.secret_seed, code)) {
      return NextResponse.json(
        { error: "Invalid or expired 6-digit attendance code." },
        { status: 400 }
      );
    }

    // 4. Haversine distance between teacher and student is within range
    const geofence = isWithinGeofence(
      liveSession.teacher_lat,
      liveSession.teacher_lng,
      student_lat,
      student_lng,
      gps_accuracy
    );
    if (!geofence.allowed) {
      return NextResponse.json(
        {
          error: `You are outside the ${geofence.maxAllowedMeters}m classroom geofence.`,
        },
        { status: 403 }
      );
    }

    // 5. WebAuthn signature verifies against users.webauthn_public_key
    const authChallengeKey = webauthnAuthKey(user.id);
    const expectedChallenge = await redis.get<string>(authChallengeKey);
    if (!expectedChallenge) {
      return NextResponse.json(
        {
          error:
            "Passkey verification challenge expired. Please retry marking attendance.",
        },
        { status: 400 }
      );
    }

    const { rpID, origin } = getWebAuthnConfig(request);
    const verification = await verifyAuthenticationResponse({
      response: assertion as unknown as AuthenticationResponseJSON,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: profile.webauthn_credential_id,
        publicKey: new Uint8Array(
          Buffer.from(profile.webauthn_public_key, "base64url")
        ),
        counter: 0,
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: "WebAuthn passkey verification failed." },
        { status: 401 }
      );
    }

    // 6. Neither hardware_hash nor webauthn_credential_id exists in attendx:used_devices:{session_id}
    const usedKey = usedDevicesKey(sessionId);
    const [hashAlreadyUsed, credAlreadyUsed] = await Promise.all([
      redis.sismember(usedKey, hardware_hash),
      redis.sismember(usedKey, profile.webauthn_credential_id),
    ]);

    if (hashAlreadyUsed === 1 || credAlreadyUsed === 1) {
      return NextResponse.json(
        {
          error:
            "This physical device or passkey has already been used for this attendance session.",
        },
        { status: 409 }
      );
    }

    // All 6 checks passed -> commit binary 1 and lock device in Redis
    const { error: upsertError } = await admin
      .from("attendance_records")
      .upsert(
        {
          session_id: sessionId,
          student_id: user.id,
          status: 1,
        },
        { onConflict: "session_id,student_id" }
      );

    if (upsertError) {
      return NextResponse.json(
        { error: "Failed to record attendance." },
        { status: 500 }
      );
    }

    await Promise.all([
      redis.sadd(usedKey, hardware_hash, profile.webauthn_credential_id),
      redis.expire(usedKey, LIVE_SESSION_TTL_SECONDS),
      redis.del(authChallengeKey),
    ]);

    return NextResponse.json({
      success: true,
      session_id: sessionId,
      status: 1,
      message: "Attendance marked successfully.",
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to verify and mark attendance." },
      { status: 500 }
    );
  }
}
