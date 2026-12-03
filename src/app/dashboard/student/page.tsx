import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import {
  StudentDashboardClient,
  type StudentEnrollmentItem,
  type StudentNotificationItem,
  type UpcomingScheduleItem,
} from "@/components/StudentDashboardClient";

async function StudentDashboardContent() {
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

  if (!profile?.role) {
    redirect("/onboarding");
  }

  if (profile.role !== "STUDENT") {
    return redirect(getDashboardPathForRole(profile.role as UserRole));
  }

  if (!profile.webauthn_credential_id) {
    redirect("/onboarding");
  }

  const { data: enrollmentsRaw } = await supabase
    .from("classroom_enrollments")
    .select(
      `
      status,
      classroom_id,
      classrooms (
        classroom_code,
        subject_code,
        subject_name,
        stream_name,
        academic_year,
        semester_term,
        departments (
          department_name,
          college_name
        )
      )
    `
    )
    .eq("student_id", user.id)
    .order("requested_at", { ascending: false });

  const enrollments: StudentEnrollmentItem[] = (enrollmentsRaw ?? [])
    .map((row) => {
      const cls = Array.isArray(row.classrooms)
        ? row.classrooms[0] ?? null
        : row.classrooms ?? null;
      if (!cls) return null;
      const dept = Array.isArray(cls.departments)
        ? cls.departments[0] ?? null
        : cls.departments ?? null;

      return {
        status: row.status as StudentEnrollmentItem["status"],
        classroom_id: row.classroom_id,
        classroom_code: cls.classroom_code,
        subject_code: cls.subject_code,
        subject_name: cls.subject_name,
        stream_name: cls.stream_name,
        academic_year: cls.academic_year,
        semester_term: cls.semester_term,
        department_name: dept?.department_name ?? "",
        college_name: dept?.college_name ?? "",
      };
    })
    .filter((item): item is StudentEnrollmentItem => item !== null);

  const approvedClassroomIds = enrollments
    .filter((e) => e.status === "APPROVED")
    .map((e) => e.classroom_id);

  let upcomingSchedules: UpcomingScheduleItem[] = [];
  if (approvedClassroomIds.length > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: schedulesRaw } = await supabase
      .from("class_schedules")
      .select(
        "id, classroom_id, scheduled_date, start_time, end_time, topic"
      )
      .in("classroom_id", approvedClassroomIds)
      .gte("scheduled_date", today)
      .order("scheduled_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(10);

    const classroomMap = new Map(
      enrollments.map((e) => [e.classroom_id, e])
    );

    upcomingSchedules = (schedulesRaw ?? []).map((s) => {
      const cls = classroomMap.get(s.classroom_id);
      return {
        id: s.id,
        classroom_id: s.classroom_id,
        subject_code: cls?.subject_code ?? "",
        subject_name: cls?.subject_name ?? "",
        scheduled_date: s.scheduled_date,
        start_time: s.start_time,
        end_time: s.end_time,
        topic: s.topic,
      };
    });
  }

  const [{ data: studentProfile }, { data: notificationsRaw }] =
    await Promise.all([
      supabase
        .from("student_profiles")
        .select("academic_year, semester_term")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("notifications")
        .select("id, target_scope, title, message, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  const notifications: StudentNotificationItem[] = (
    notificationsRaw ?? []
  ).map((n) => ({
    id: n.id,
    target_scope: n.target_scope,
    title: n.title,
    message: n.message,
    created_at: n.created_at,
  }));

  return (
    <StudentDashboardClient
      userEmail={user.email ?? ""}
      fullName={profile.full_name}
      currentAcademicYear={studentProfile?.academic_year ?? 1}
      currentSemesterTerm={studentProfile?.semester_term ?? 1}
      enrollments={enrollments}
      upcomingSchedules={upcomingSchedules}
      notifications={notifications}
    />
  );
}

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={null}>
      <StudentDashboardContent />
    </Suspense>
  );
}
