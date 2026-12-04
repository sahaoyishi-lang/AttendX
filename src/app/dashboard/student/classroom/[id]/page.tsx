import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import { buildClassroomAttendanceMatrix } from "@/lib/attendance/matrix";
import { StudentClassroomDetailClient } from "@/components/StudentClassroomDetailClient";

async function StudentClassroomContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("users")
    .select("role, full_name, webauthn_credential_id")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.role || !profile.webauthn_credential_id) {
    redirect("/onboarding");
  }

  if (profile.role !== "STUDENT") {
    return redirect(getDashboardPathForRole(profile.role as UserRole));
  }

  const { data: enrollment } = await admin
    .from("classroom_enrollments")
    .select("status")
    .eq("classroom_id", id)
    .eq("student_id", user.id)
    .maybeSingle();

  if (!enrollment || enrollment.status !== "APPROVED") {
    notFound();
  }

  const matrix = await buildClassroomAttendanceMatrix(admin, id);
  if (!matrix) {
    notFound();
  }

  return (
    <StudentClassroomDetailClient
      userEmail={user.email ?? ""}
      fullName={profile.full_name}
      matrix={matrix}
    />
  );
}

export default function StudentClassroomPage(context: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <StudentClassroomContent params={context.params} />
    </Suspense>
  );
}
