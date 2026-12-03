import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";

export type UserRole = "HOD" | "TEACHER" | "STUDENT";

const ROLE_DASHBOARD_MAP: Record<UserRole, string> = {
  HOD: "/dashboard/hod",
  TEACHER: "/dashboard/teacher",
  STUDENT: "/dashboard/student",
};

export function getDashboardPathForRole(role: UserRole): string {
  return ROLE_DASHBOARD_MAP[role];
}

export async function resolvePostLoginRedirect(
  _supabase: SupabaseClient,
  userId: string
): Promise<string> {
  const admin = createAdminClient();
  const { data: userRecord, error } = await admin
    .from("users")
    .select("role, webauthn_credential_id")
    .eq("id", userId)
    .maybeSingle();

  if (error || !userRecord?.role) {
    return "/onboarding";
  }

  const role = userRecord.role as UserRole;
  if (role === "STUDENT" && !userRecord.webauthn_credential_id) {
    return "/onboarding";
  }

  return ROLE_DASHBOARD_MAP[role] ?? "/onboarding";
}
