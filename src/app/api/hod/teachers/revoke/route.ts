import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { hodTeacherRevokeSchema } from "@/lib/classrooms/validation";
import { resolveHodDepartment } from "@/lib/hod/auth";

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
    const parsed = hodTeacherRevokeSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }

    const { teacherId, departmentId: reqDeptId, status } = parsed.data;
    const hodCheck = await resolveHodDepartment(supabase, user.id, reqDeptId);
    if (!hodCheck.departmentId) {
      return NextResponse.json(
        { error: hodCheck.error?.message ?? "Forbidden." },
        { status: hodCheck.error?.status ?? 403 }
      );
    }

    const admin = createAdminClient();
    const { data: updatedLink, error: updateError } = await admin
      .from("department_teachers")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("department_id", hodCheck.departmentId)
      .eq("teacher_id", teacherId)
      .select("teacher_id, status")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        { error: updateError.message || "Failed to update teacher access." },
        { status: 400 }
      );
    }

    if (!updatedLink) {
      return NextResponse.json(
        { error: "Teacher record not found in this department." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      teacherId,
      status: updatedLink.status,
      message:
        updatedLink.status === "REVOKED"
          ? "Teacher access revoked. They can no longer create classrooms in this department."
          : "Teacher access restored.",
    });
  } catch (error) {
    console.error("PATCH /api/hod/teachers/revoke error:", error);
    return NextResponse.json(
      { error: "Unexpected error updating teacher status." },
      { status: 500 }
    );
  }
}
