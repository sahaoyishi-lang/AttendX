import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import {
  HodDashboardClient,
  type HodClassroomItem,
  type HodExplorerStudent,
  type HodTeacherItem,
} from "@/components/HodDashboardClient";

async function HodDashboardContent() {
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

  if (profile.role !== "HOD") {
    return redirect(getDashboardPathForRole(profile.role as UserRole));
  }

  const { data: department } = await supabase
    .from("departments")
    .select("id, dept_code, college_name, university_name, department_name")
    .eq("hod_id", user.id)
    .maybeSingle();

  let teachers: HodTeacherItem[] = [];
  let classrooms: HodClassroomItem[] = [];
  let explorerStudents: HodExplorerStudent[] = [];

  if (department) {
    const [{ data: dtRows }, { data: classroomRows }] = await Promise.all([
      supabase
        .from("department_teachers")
        .select("teacher_id, status")
        .eq("department_id", department.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("classrooms")
        .select(
          "id, classroom_code, subject_code, subject_name, stream_name, academic_year, semester_term, is_active, teacher_id"
        )
        .eq("department_id", department.id)
        .order("created_at", { ascending: false }),
    ]);

    const teacherIds = Array.from(
      new Set([
        ...(dtRows ?? []).map((r) => r.teacher_id),
        ...(classroomRows ?? []).map((c) => c.teacher_id),
      ])
    );

    const { data: teacherUsers } =
      teacherIds.length > 0
        ? await supabase
            .from("users")
            .select("id, full_name, email")
            .in("id", teacherIds)
        : { data: [] };

    const teacherMap = new Map(
      (teacherUsers ?? []).map((u) => [u.id, u])
    );

    teachers = (dtRows ?? []).map((row) => {
      const u = teacherMap.get(row.teacher_id);
      return {
        teacher_id: row.teacher_id,
        status: row.status as HodTeacherItem["status"],
        full_name: u?.full_name ?? "Faculty Member",
        email: u?.email ?? "",
      };
    });

    classrooms = (classroomRows ?? []).map((c) => {
      const u = teacherMap.get(c.teacher_id);
      return {
        id: c.id,
        classroom_code: c.classroom_code,
        subject_code: c.subject_code,
        subject_name: c.subject_name,
        stream_name: c.stream_name,
        academic_year: c.academic_year,
        semester_term: c.semester_term,
        is_active: c.is_active,
        teacher_name: u?.full_name ?? "Faculty Member",
      };
    });

    const classroomIds = classrooms.map((c) => c.id);
    if (classroomIds.length > 0) {
      const { data: approvedEnrollments } = await supabase
        .from("classroom_enrollments")
        .select("classroom_id, student_id")
        .in("classroom_id", classroomIds)
        .eq("status", "APPROVED");

      const studentMap = new Map<string, Set<string>>();
      for (const row of approvedEnrollments ?? []) {
        const set = studentMap.get(row.student_id) ?? new Set<string>();
        set.add(row.classroom_id);
        studentMap.set(row.student_id, set);
      }

      const studentIds = Array.from(studentMap.keys());
      if (studentIds.length > 0) {
        const { data: studentUsers } = await supabase
          .from("users")
          .select("id, full_name")
          .in("id", studentIds);

        explorerStudents = (studentUsers ?? [])
          .map((su) => ({
            id: su.id,
            full_name: su.full_name,
            classroom_ids: Array.from(studentMap.get(su.id) ?? []),
          }))
          .sort((a, b) => a.full_name.localeCompare(b.full_name));
      }
    }
  }

  return (
    <HodDashboardClient
      userEmail={user.email ?? ""}
      fullName={profile.full_name}
      department={department ?? null}
      teachers={teachers}
      classrooms={classrooms}
      explorerStudents={explorerStudents}
    />
  );
}

export default function HodDashboardPage() {
  return (
    <Suspense fallback={null}>
      <HodDashboardContent />
    </Suspense>
  );
}
