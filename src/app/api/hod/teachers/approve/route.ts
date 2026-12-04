import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { hodTeacherApproveSchema } from "@/lib/classrooms/validation";
import { resolveHodDepartment } from "@/lib/hod/auth";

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

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = hodTeacherApproveSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }

    const { teacherId, departmentId: reqDeptId, action } = parsed.data;
    const hodCheck = await resolveHodDepartment(supabase, user.id, reqDeptId);
    if (!hodCheck.departmentId) {
      return NextResponse.json(
        { error: hodCheck.error?.message ?? "Forbidden." },
        { status: hodCheck.error?.status ?? 403 }
      );
    }

    const departmentId = hodCheck.departmentId;
    const nextStatus = action === "APPROVE" ? "APPROVED" : "REVOKED";

    const admin = createAdminClient();
    const { data: updatedLink, error: updateLinkError } = await admin
      .from("department_teachers")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("department_id", departmentId)
      .eq("teacher_id", teacherId)
      .select("teacher_id, status")
      .maybeSingle();

    if (updateLinkError) {
      return NextResponse.json(
        { error: updateLinkError.message || "Failed to update teacher status." },
        { status: 400 }
      );
    }

    if (!updatedLink) {
      return NextResponse.json(
        { error: "Teacher request not found in this department." },
        { status: 404 }
      );
    }

    if (action === "APPROVE") {
      const { error: activateError } = await admin
        .from("classrooms")
        .update({ is_active: true })
        .eq("department_id", departmentId)
        .eq("teacher_id", teacherId)
        .eq("is_active", false);

      if (activateError) {
        return NextResponse.json(
          {
            error:
              activateError.message ||
              "Teacher approved, but failed to activate pending classrooms.",
          },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      teacherId,
      status: nextStatus,
      message:
        action === "APPROVE"
          ? "Teacher approved and pending classrooms activated."
          : "Teacher request rejected.",
    });
  } catch (error) {
    console.error("POST /api/hod/teachers/approve error:", error);
    return NextResponse.json(
      { error: "Unexpected error processing teacher approval." },
      { status: 500 }
    );
  }
}
