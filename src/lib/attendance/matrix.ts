import type { SupabaseClient } from "@supabase/supabase-js";

export interface AttendanceSessionColumn {
  id: string;
  session_date: string;
  start_time: string;
  status: string;
}

export interface AttendanceStudentRow {
  student_id: string;
  class_roll_no: string;
  full_name: string;
  phone: string;
  records: Record<string, 0 | 1>;
  total_present: number;
  total_sessions: number;
  attendance_pct: number;
}

export interface ClassroomAttendanceMatrix {
  classroom_id: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  stream_name: string;
  academic_year: number;
  semester_term: number;
  min_attendance_pct: number;
  sessions: AttendanceSessionColumn[];
  rows: AttendanceStudentRow[];
}

/**
 * Builds the Excel-style attendance matrix for a classroom, optionally filtered to one student.
 */
export async function buildClassroomAttendanceMatrix(
  supabase: SupabaseClient,
  classroomId: string,
  filterStudentId?: string
): Promise<ClassroomAttendanceMatrix | null> {
  const { data: classroom } = await supabase
    .from("classrooms")
    .select(
      "id, classroom_code, subject_code, subject_name, stream_name, academic_year, semester_term, min_attendance_pct"
    )
    .eq("id", classroomId)
    .maybeSingle();

  if (!classroom) return null;

  const [{ data: sessionsRaw }, { data: enrollmentsRaw }] = await Promise.all([
    supabase
      .from("class_sessions")
      .select("id, session_date, start_time, status")
      .eq("classroom_id", classroomId)
      .order("session_date", { ascending: true })
      .order("start_time", { ascending: true }),
    supabase
      .from("classroom_enrollments")
      .select("student_id")
      .eq("classroom_id", classroomId)
      .eq("status", "APPROVED"),
  ]);

  const sessions: AttendanceSessionColumn[] = sessionsRaw ?? [];
  let studentIds = (enrollmentsRaw ?? []).map((e) => e.student_id);

  if (filterStudentId && filterStudentId !== "ALL") {
    studentIds = studentIds.filter((id) => id === filterStudentId);
  }

  if (studentIds.length === 0) {
    return {
      classroom_id: classroom.id,
      classroom_code: classroom.classroom_code,
      subject_code: classroom.subject_code,
      subject_name: classroom.subject_name,
      stream_name: classroom.stream_name,
      academic_year: classroom.academic_year,
      semester_term: classroom.semester_term,
      min_attendance_pct: Number(classroom.min_attendance_pct),
      sessions,
      rows: [],
    };
  }

  const sessionIds = sessions.map((s) => s.id);

  const [{ data: usersRaw }, { data: profilesRaw }, { data: recordsRaw }] =
    await Promise.all([
      supabase
        .from("users")
        .select("id, full_name, phone")
        .in("id", studentIds),
      supabase
        .from("student_profiles")
        .select("user_id, class_roll_no")
        .in("user_id", studentIds),
      sessionIds.length > 0
        ? supabase
            .from("attendance_records")
            .select("session_id, student_id, status")
            .in("session_id", sessionIds)
            .in("student_id", studentIds)
        : Promise.resolve({ data: [] as { session_id: string; student_id: string; status: number }[] }),
    ]);

  const userMap = new Map((usersRaw ?? []).map((u) => [u.id, u]));
  const profileMap = new Map(
    (profilesRaw ?? []).map((p) => [p.user_id, p])
  );

  const recordMap = new Map<string, 0 | 1>();
  for (const r of recordsRaw ?? []) {
    recordMap.set(`${r.student_id}:${r.session_id}`, r.status === 1 ? 1 : 0);
  }

  const totalSessions = sessions.length;

  const rows: AttendanceStudentRow[] = studentIds
    .map((studentId) => {
      const user = userMap.get(studentId);
      const profile = profileMap.get(studentId);
      const records: Record<string, 0 | 1> = {};
      let totalPresent = 0;

      for (const session of sessions) {
        const val = recordMap.get(`${studentId}:${session.id}`) ?? 0;
        records[session.id] = val;
        if (val === 1) totalPresent += 1;
      }

      const attendancePct =
        totalSessions > 0
          ? Number(((totalPresent / totalSessions) * 100).toFixed(2))
          : 100;

      return {
        student_id: studentId,
        class_roll_no: profile?.class_roll_no ?? "-",
        full_name: user?.full_name ?? "Student",
        phone: user?.phone ?? "",
        records,
        total_present: totalPresent,
        total_sessions: totalSessions,
        attendance_pct: attendancePct,
      };
    })
    .sort((a, b) =>
      a.class_roll_no.localeCompare(b.class_roll_no, undefined, {
        numeric: true,
      })
    );

  return {
    classroom_id: classroom.id,
    classroom_code: classroom.classroom_code,
    subject_code: classroom.subject_code,
    subject_name: classroom.subject_name,
    stream_name: classroom.stream_name,
    academic_year: classroom.academic_year,
    semester_term: classroom.semester_term,
    min_attendance_pct: Number(classroom.min_attendance_pct),
    sessions,
    rows,
  };
}
