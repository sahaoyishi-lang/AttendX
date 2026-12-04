import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveHodDepartment } from "@/lib/hod/auth";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id: classroomId } = await context.params;
    const hodCheck = await resolveHodDepartment(supabase, user.id);

    if (!hodCheck.departmentId) {
      return NextResponse.json(
        { error: hodCheck.error?.message ?? "Forbidden." },
        { status: hodCheck.error?.status ?? 403 }
      );
    }

    const admin = createAdminClient();
    const { data: deletedClassroom, error: deleteError } = await admin
      .from("classrooms")
      .delete()
      .eq("id", classroomId)
      .eq("department_id", hodCheck.departmentId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      return NextResponse.json(
        { error: deleteError.message || "Failed to delete classroom." },
        { status: 400 }
      );
    }

    if (!deletedClassroom) {
      return NextResponse.json(
        { error: "Classroom not found in your department." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      deletedId: deletedClassroom.id,
      message: "Classroom permanently deleted.",
    });
  } catch (error) {
    console.error("DELETE /api/hod/classrooms/[id] error:", error);
    return NextResponse.json(
      { error: "Unexpected error deleting classroom." },
      { status: 500 }
    );
  }
}
