"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpCircle,
  Bell,
  Building2,
  Check,
  Copy,
  Filter,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { AttendanceSpreadsheet } from "@/components/AttendanceSpreadsheet";
import type { ClassroomAttendanceMatrix } from "@/lib/attendance/matrix";
import {
  ACADEMIC_YEAR_OPTIONS,
  SEMESTER_TERM_OPTIONS,
  formatAcademicYearSemester,
} from "@/lib/onboarding/validation";

export interface HodDepartmentInfo {
  id: string;
  dept_code: string;
  college_name: string;
  university_name: string;
  department_name: string;
}

export interface HodTeacherItem {
  teacher_id: string;
  status: "PENDING" | "APPROVED" | "REVOKED";
  full_name: string;
  email: string;
}

export interface HodClassroomItem {
  id: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  stream_name: string;
  academic_year: number;
  semester_term: number;
  is_active: boolean;
  teacher_name: string;
}

export interface HodExplorerStudent {
  id: string;
  full_name: string;
  classroom_ids: string[];
}

interface HodDashboardClientProps {
  userEmail: string;
  fullName: string;
  department: HodDepartmentInfo | null;
  teachers: HodTeacherItem[];
  classrooms: HodClassroomItem[];
  explorerStudents: HodExplorerStudent[];
}

export function HodDashboardClient({
  userEmail,
  fullName,
  department,
  teachers,
  classrooms,
  explorerStudents,
}: HodDashboardClientProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [busyTeacherId, setBusyTeacherId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<HodClassroomItem | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cascading Explorer State: Stream -> Student -> Year -> Semester -> Subject
  const streams = useMemo(
    () => Array.from(new Set(classrooms.map((c) => c.stream_name))).sort(),
    [classrooms]
  );
  const [selectedStream, setSelectedStream] = useState<string>(
    streams[0] ?? ""
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>("ALL");
  const [selectedYear, setSelectedYear] = useState<string>("ALL");
  const [selectedSem, setSelectedSem] = useState<string>("ALL");
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>("");
  const [explorerMatrix, setExplorerMatrix] =
    useState<ClassroomAttendanceMatrix | null>(null);
  const [explorerLoading, setExplorerLoading] = useState(false);

  // Scoped Notification Broadcast state
  const [notifScope, setNotifScope] = useState<
    "DEPARTMENT" | "STREAM" | "CLASSROOM"
  >("DEPARTMENT");
  const [notifStream, setNotifStream] = useState<string>(streams[0] ?? "");
  const [notifClassroomId, setNotifClassroomId] = useState<string>(
    classrooms[0]?.id ?? ""
  );
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [sendingNotif, setSendingNotif] = useState(false);
  const [promotingStudent, setPromotingStudent] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const classroomsInStream = useMemo(
    () =>
      selectedStream
        ? classrooms.filter((c) => c.stream_name === selectedStream)
        : classrooms,
    [classrooms, selectedStream]
  );

  const studentsInStream = useMemo(() => {
    const streamClassroomIds = new Set(classroomsInStream.map((c) => c.id));
    return explorerStudents.filter((s) =>
      s.classroom_ids.some((cid) => streamClassroomIds.has(cid))
    );
  }, [classroomsInStream, explorerStudents]);

  const filteredSubjects = useMemo(() => {
    return classroomsInStream.filter((c) => {
      if (selectedStudentId !== "ALL") {
        const stu = explorerStudents.find((s) => s.id === selectedStudentId);
        if (!stu || !stu.classroom_ids.includes(c.id)) return false;
      }
      if (selectedYear !== "ALL" && c.academic_year !== Number(selectedYear)) {
        return false;
      }
      if (selectedSem !== "ALL" && c.semester_term !== Number(selectedSem)) {
        return false;
      }
      return true;
    });
  }, [
    classroomsInStream,
    explorerStudents,
    selectedSem,
    selectedStudentId,
    selectedYear,
  ]);

  const effectiveClassroomId = useMemo(
    () =>
      filteredSubjects.find((s) => s.id === selectedClassroomId)?.id ??
      filteredSubjects[0]?.id ??
      "",
    [filteredSubjects, selectedClassroomId]
  );

  useEffect(() => {
    if (!effectiveClassroomId) {
      return;
    }

    let cancelled = false;
    fetch(
      `/api/hod/explorer?classroomId=${encodeURIComponent(
        effectiveClassroomId
      )}&studentId=${encodeURIComponent(selectedStudentId)}`
    )
      .then((res) => res.json())
      .then((data: { matrix?: ClassroomAttendanceMatrix }) => {
        if (!cancelled) {
          setExplorerMatrix(data.matrix ?? null);
          setExplorerLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExplorerMatrix(null);
          setExplorerLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveClassroomId, selectedStudentId]);

  async function handleCopyDeptCode() {
    if (!department?.dept_code) return;
    await navigator.clipboard.writeText(department.dept_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleApproveOrReject(
    teacherId: string,
    action: "APPROVE" | "REJECT"
  ) {
    setBusyTeacherId(teacherId);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/hod/teachers/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId,
          departmentId: department?.id,
          action,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to process teacher request.");
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Network error while updating teacher approval.");
    } finally {
      setBusyTeacherId(null);
    }
  }

  async function handleRevokeToggle(
    teacherId: string,
    nextStatus: "REVOKED" | "APPROVED"
  ) {
    setBusyTeacherId(teacherId);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/hod/teachers/revoke", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId,
          departmentId: department?.id,
          status: nextStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to update teacher status.");
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Network error while updating teacher status.");
    } finally {
      setBusyTeacherId(null);
    }
  }

  async function handleDeleteClassroom(classroomId: string) {
    setDeletingId(classroomId);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/hod/classrooms/${classroomId}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to delete classroom.");
        return;
      }
      setConfirmDelete(null);
      router.refresh();
    } catch {
      setErrorMessage("Network error while deleting classroom.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleBroadcastNotification(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSendingNotif(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_scope: notifScope,
          stream_name: notifScope === "STREAM" ? notifStream : "",
          classroom_id: notifScope === "CLASSROOM" ? notifClassroomId : undefined,
          title: notifTitle,
          message: notifMessage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to send broadcast.");
        return;
      }
      setNotifTitle("");
      setNotifMessage("");
      setStatusMessage("Notification broadcast sent.");
    } finally {
      setSendingNotif(false);
    }
  }

  async function handlePromoteSelectedStudent() {
    if (selectedStudentId === "ALL") return;
    setErrorMessage(null);
    setStatusMessage(null);
    setPromotingStudent(true);
    try {
      const res = await fetch("/api/students/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: selectedStudentId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to promote student.");
        return;
      }
      setStatusMessage(data.message ?? "Student promoted to next semester.");
      router.refresh();
    } finally {
      setPromotingStudent(false);
    }
  }

  const pendingTeachers = teachers.filter((t) => t.status === "PENDING");
  const managedTeachers = teachers.filter((t) => t.status !== "PENDING");

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <DashboardHeader
          role="HOD"
          fullName={fullName}
          userEmail={userEmail}
        />

        {/* Department Header Card */}
        {department && (
          <section className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-white dark:bg-slate-900 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-3 text-indigo-600 dark:text-indigo-400">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {department.department_name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {department.college_name} · {department.university_name}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Department ID:
              </span>
              <code className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono font-bold tracking-widest text-indigo-700 dark:text-indigo-300">
                {department.dept_code}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyDeptCode()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </section>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            {statusMessage}
          </div>
        )}

        {/* Hierarchical Record Explorer: Stream -> Student Name -> Year -> Semester -> Subject */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Hierarchical Record Explorer
              </h2>
            </div>
            {selectedStudentId !== "ALL" && (
              <button
                type="button"
                disabled={promotingStudent}
                onClick={() => void handlePromoteSelectedStudent()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                {promotingStudent ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                )}
                Promote Student Semester
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label
                htmlFor="expStream"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                1. Stream
              </label>
              <select
                id="expStream"
                value={selectedStream}
                onChange={(e) => {
                  setSelectedStream(e.target.value);
                  setSelectedStudentId("ALL");
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">All Streams</option>
                {streams.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expStudent"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                2. Student Name
              </label>
              <select
                id="expStudent"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Students</option>
                {studentsInStream.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expYear"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                3. Year
              </label>
              <select
                id="expYear"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Years</option>
                {ACADEMIC_YEAR_OPTIONS.map((y) => (
                  <option key={y.value} value={y.value}>
                    {y.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expSem"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                4. Semester
              </label>
              <select
                id="expSem"
                value={selectedSem}
                onChange={(e) => setSelectedSem(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Semesters</option>
                {SEMESTER_TERM_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expSubject"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                5. Subject
              </label>
              <select
                id="expSubject"
                value={effectiveClassroomId}
                onChange={(e) => {
                  setExplorerLoading(true);
                  setSelectedClassroomId(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {filteredSubjects.length === 0 ? (
                  <option value="">No matching subjects</option>
                ) : (
                  filteredSubjects.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.subject_code} — {c.subject_name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {explorerLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading attendance sheet...
            </div>
          ) : effectiveClassroomId && explorerMatrix ? (
            <AttendanceSpreadsheet matrix={explorerMatrix} />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
              Select a subject to inspect its attendance sheet.
            </div>
          )}
        </section>

        {/* Scoped Notification Broadcast */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Broadcast Scoped Notification
            </h2>
          </div>

          <form onSubmit={handleBroadcastNotification} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Target Scope
                </label>
                <select
                  value={notifScope}
                  onChange={(e) =>
                    setNotifScope(
                      e.target.value as "DEPARTMENT" | "STREAM" | "CLASSROOM"
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="DEPARTMENT">Entire Department</option>
                  <option value="STREAM">Specific Stream</option>
                  <option value="CLASSROOM">Specific Classroom</option>
                </select>
              </div>

              {notifScope === "STREAM" && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Stream
                  </label>
                  <select
                    value={notifStream}
                    onChange={(e) => setNotifStream(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {streams.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {notifScope === "CLASSROOM" && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Classroom
                  </label>
                  <select
                    value={notifClassroomId}
                    onChange={(e) => setNotifClassroomId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.subject_code} — {c.subject_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="e.g. Mid-Sem Schedule"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Message
                </label>
                <input
                  type="text"
                  required
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Enter announcement message..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingNotif}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {sendingNotif && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Send Broadcast
              </button>
            </div>
          </form>
        </section>

        {/* Pending Teacher Requests */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Pending Faculty Approvals ({pendingTeachers.length})
          </h2>

          {pendingTeachers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
              No pending faculty approval requests.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingTeachers.map((t) => {
                const isBusy = busyTeacherId === t.teacher_id;
                return (
                  <div
                    key={t.teacher_id}
                    className="rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {t.full_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.email}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleApproveOrReject(t.teacher_id, "REJECT")
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/60 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleApproveOrReject(t.teacher_id, "APPROVE")
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Approve & Activate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Managed Faculty (Approved / Revoked) */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Department Faculty ({managedTeachers.length})
          </h2>

          {managedTeachers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
              No approved or revoked faculty yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {managedTeachers.map((t) => {
                const isBusy = busyTeacherId === t.teacher_id;
                const isApproved = t.status === "APPROVED";
                return (
                  <div
                    key={t.teacher_id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {t.full_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.email}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleRevokeToggle(
                          t.teacher_id,
                          isApproved ? "REVOKED" : "APPROVED"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        isApproved
                          ? "border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                          : "bg-indigo-600 hover:bg-indigo-700 text-white"
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isApproved ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Revoke
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Restore
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Department Classrooms */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Department Classrooms ({classrooms.length})
          </h2>

          {classrooms.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
              No classrooms have been created in this department yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {classrooms.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold uppercase text-indigo-600 dark:text-indigo-400">
                        {c.subject_code} · {c.classroom_code}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {c.subject_name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(c)}
                      aria-label={`Delete ${c.subject_name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                    <div>Faculty: {c.teacher_name}</div>
                    <div>
                      {formatAcademicYearSemester(
                        c.academic_year,
                        c.semester_term
                      )}{" "}
                      · {c.stream_name}
                    </div>
                    <div>
                      Status:{" "}
                      <span
                        className={
                          c.is_active
                            ? "text-emerald-600 dark:text-emerald-400 font-medium"
                            : "text-amber-600 dark:text-amber-400 font-medium"
                        }
                      >
                        {c.is_active ? "Active" : "Pending"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Dialog for Classroom Deletion */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Delete Classroom?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Are you sure you want to permanently delete{" "}
              <strong>
                {confirmDelete.subject_code} — {confirmDelete.subject_name}
              </strong>
              ? This removes all enrollments, sessions, and attendance records
              for this classroom.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingId === confirmDelete.id}
                onClick={() => void handleDeleteClassroom(confirmDelete.id)}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                {deletingId === confirmDelete.id && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
