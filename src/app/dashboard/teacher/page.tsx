import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import { getRedis } from "@/lib/redis";
import {
  deviceResetKey,
  teacherResetsKey,
} from "@/app/api/webauthn/reset-request/route";
import {
  TeacherDashboardClient,
  type DeviceResetRequestItem,
  type PendingEnrollmentItem,
  type TeacherClassroomItem,
} from "@/components/TeacherDashboardClient";

async function TeacherDashboardContent() {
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

  const { data: classroomsRaw } = await supabase
    .from("classrooms")
    .select(
      `
      id,
      classroom_code,
      stream_name,
      academic_year,
      semester_term,
      subject_code,
      subject_name,
      is_active,
      departments (
        college_name,
        university_name,
        department_name
      )
    `
    )
    .eq("teacher_id", user.id)
    .order("created_at", { ascending: false });

  const classrooms: TeacherClassroomItem[] = (classroomsRaw ?? []).map((c) => {
    const dept = Array.isArray(c.departments)
      ? c.departments[0] ?? null
      : c.departments ?? null;
    return {
      id: c.id,
      classroom_code: c.classroom_code,
      stream_name: c.stream_name,
      academic_year: c.academic_year,
      semester_term: c.semester_term,
      subject_code: c.subject_code,
      subject_name: c.subject_name,
      is_active: c.is_active,
      department: dept,
    };
  });

  const classroomIds = classrooms.map((c) => c.id);
  let pendingEnrollments: PendingEnrollmentItem[] = [];

  if (classroomIds.length > 0) {
    const { data: pendingRows } = await supabase
      .from("classroom_enrollments")
      .select("classroom_id, student_id, status, requested_at")
      .in("classroom_id", classroomIds)
      .eq("status", "PENDING")
      .order("requested_at", { ascending: false });

    if (pendingRows && pendingRows.length > 0) {
      const studentIds = Array.from(
        new Set(pendingRows.map((r) => r.student_id))
      );

      const [{ data: usersData }, { data: profilesData }] = await Promise.all([
        supabase
          .from("users")
          .select("id, full_name, email")
          .in("id", studentIds),
        supabase
          .from("student_profiles")
          .select(
            "user_id, class_roll_no, registration_no, admit_card_no, academic_year, semester_term, stream_name"
          )
          .in("user_id", studentIds),
      ]);

      const classroomMap = new Map(classrooms.map((c) => [c.id, c]));
      const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));
      const profileMap = new Map(
        (profilesData ?? []).map((p) => [p.user_id, p])
      );

      pendingEnrollments = pendingRows.map((row) => {
        const cls = classroomMap.get(row.classroom_id);
        const stu = userMap.get(row.student_id);
        const sp = profileMap.get(row.student_id);
        return {
          classroom_id: row.classroom_id,
          student_id: row.student_id,
          status: row.status,
          requested_at: row.requested_at,
          classroom_code: cls?.classroom_code ?? "",
          subject_code: cls?.subject_code ?? "",
          subject_name: cls?.subject_name ?? "",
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
  }

  let deviceResets: DeviceResetRequestItem[] = [];
  try {
    const redis = getRedis();
    const resetStudentIds = await redis.smembers(teacherResetsKey(user.id));
    if (resetStudentIds.length > 0) {
      const items = await Promise.all(
        resetStudentIds.map((sid) =>
          redis.get<DeviceResetRequestItem>(deviceResetKey(sid))
        )
      );
      deviceResets = items.filter(
        (item): item is DeviceResetRequestItem => item !== null
      );
    }
  } catch {
    deviceResets = [];
  }

  return (
    <TeacherDashboardClient
      userEmail={user.email ?? ""}
      fullName={profile.full_name}
      classrooms={classrooms}
      pendingEnrollments={pendingEnrollments}
      deviceResets={deviceResets}
    />
  );
}

export default function TeacherDashboardPage() {
  return (
    <Suspense fallback={null}>
      <TeacherDashboardContent />
    </Suspense>
  );
}
