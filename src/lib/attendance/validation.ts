import { z } from "zod";

export const startAttendanceSchema = z.object({
  classroom_id: z.string().uuid("Invalid classroom ID."),
  teacher_lat: z.number().min(-90).max(90),
  teacher_lng: z.number().min(-180).max(180),
});

export const markAttendanceSchema = z.object({
  session_id: z.string().uuid("Invalid session ID.").optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, "Attendance code must be 6 alphanumeric characters."),
  student_lat: z.number().min(-90).max(90),
  student_lng: z.number().min(-180).max(180),
  gps_accuracy: z.number().min(0).max(5000),
  hardware_hash: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, "Invalid hardware hash."),
  assertion: z.custom<Record<string, unknown>>(
    (val) => typeof val === "object" && val !== null,
    "WebAuthn assertion is required."
  ),
});

export const endAttendanceSchema = z.object({
  session_id: z.string().uuid("Invalid session ID."),
});

export interface LiveSessionCache {
  classroom_id: string;
  teacher_lat: number;
  teacher_lng: number;
  secret_seed: string;
}

export const LIVE_SESSION_TTL_SECONDS = 900; // 15 minutes
export const liveSessionKey = (sessionId: string) =>
  `attendx:live_session:${sessionId}`;
export const usedDevicesKey = (sessionId: string) =>
  `attendx:used_devices:${sessionId}`;
export const webauthnAuthKey = (userId: string) =>
  `attendx:webauthn:auth:${userId}`;
