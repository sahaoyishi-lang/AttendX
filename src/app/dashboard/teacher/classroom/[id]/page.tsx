import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import { buildClassroomAttendanceMatrix } from "@/lib/attendance/matrix";
import { TeacherClassroomDetailClient } from "@/components/TeacherClassroomDetailClient";
import type { PendingEnrollmentItem } from "@/components/TeacherDashboardClient";

async function TeacherClassroomContent({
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
    .select("role, full_name")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.role) {
    redirect("/onboarding");
  }

  if (profile.role !== "TEACHER") {
    return redirect(getDashboardPathForRole(profile.role as UserRole));
  }

  const { data: classroom } = await admin
    .from("classrooms")
    .select("id, is_active, teacher_id")
    .eq("id", id)
    .eq("teacher_id", user.id)
    .maybeSingle();

  if (!classroom) {
    notFound();
  }

  const matrix = await buildClassroomAttendanceMatrix(admin, id);
  if (!matrix) {
    notFound();
  }

  const { data: pendingRows } = await admin
    .from("classroom_enrollments")
    .select("classroom_id, student_id, status, requested_at")
    .eq("classroom_id", id)
    .eq("status", "PENDING")
    .order("requested_at", { ascending: false });

  let pendingEnrollments: PendingEnrollmentItem[] = [];
  if (pendingRows && pendingRows.length > 0) {
    const studentIds = pendingRows.map((r) => r.student_id);
    const [{ data: usersData }, { data: profilesData }] = await Promise.all([
      admin
        .from("users")
        .select("id, full_name, email")
        .in("id", studentIds),
      admin
        .from("student_profiles")
        .select(
          "user_id, class_roll_no, registration_no, admit_card_no, academic_year, semester_term, stream_name"
        )
        .in("user_id", studentIds),
    ]);

    const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));
    const profileMap = new Map(
      (profilesData ?? []).map((p) => [p.user_id, p])
    );

    pendingEnrollments = pendingRows.map((row) => {
      const stu = userMap.get(row.student_id);
      const sp = profileMap.get(row.student_id);
      return {
        classroom_id: row.classroom_id,
        student_id: row.student_id,
        status: row.status,
        requested_at: row.requested_at,
        classroom_code: matrix.classroom_code,
        subject_code: matrix.subject_code,
        subject_name: matrix.subject_name,
        full_name: stu?.full_name ?? "Unknown Student",
        email: stu?.email ?? "",
        class_roll_no: sp?.class_roll_no ?? "-",
        registration_no: sp?.registration_no ?? "-",
        admit_card_no: sp?.admit_card_no ?? "-",
        academic_year: sp?.academic_year ?? 1,
        semester_term: sp?.semester_term ?? 1,
        stream_name: sp?.stream_name ?? "-",
      };
    });
  }

  return (
    <TeacherClassroomDetailClient
      userEmail={user.email ?? ""}
      fullName={profile.full_name}
      isActive={classroom.is_active}
      initialMatrix={matrix}
      pendingEnrollments={pendingEnrollments}
    />
  );
}

export default function TeacherClassroomPage(context: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <TeacherClassroomContent params={context.params} />
    </Suspense>
  );
}
