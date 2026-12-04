import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";

export interface HodDepartmentResult {
  departmentId: string | null;
  error?: { message: string; status: number };
}

/**
 * Verifies the authenticated user is an HoD and resolves their owned department ID.
 */
export async function resolveHodDepartment(
  supabase: SupabaseClient,
  userId: string,
  requestedDepartmentId?: string
): Promise<HodDepartmentResult> {
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("users")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || profile.role !== "HOD") {
    return {
      departmentId: null,
      error: { message: "HoD privileges required.", status: 403 },
    };
  }

  let query = supabase
    .from("departments")
    .select("id")
    .eq("hod_id", userId);

  if (requestedDepartmentId) {
    query = query.eq("id", requestedDepartmentId);
  }

  const { data: department, error } = await query.maybeSingle();

  if (error) {
    return {
      departmentId: null,
      error: { message: "Failed to verify department ownership.", status: 500 },
    };
  }

  if (!department) {
    return {
      departmentId: null,
      error: { message: "Department not found for this HoD.", status: 404 },
    };
  }

  return { departmentId: department.id };
}
