"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  CalendarPlus,
  Check,
  Copy,
  Loader2,
  QrCode,
  Save,
  UserCheck,
  X,
} from "lucide-react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { AttendanceSpreadsheet } from "@/components/AttendanceSpreadsheet";
import { TeacherAttendanceModal } from "@/components/TeacherAttendanceModal";
import type { ClassroomAttendanceMatrix } from "@/lib/attendance/matrix";
import type { PendingEnrollmentItem } from "@/components/TeacherDashboardClient";
import { formatAcademicYearSemester } from "@/lib/onboarding/validation";

interface TeacherClassroomDetailClientProps {
  userEmail: string;
  fullName: string;
  isActive: boolean;
  initialMatrix: ClassroomAttendanceMatrix;
  pendingEnrollments: PendingEnrollmentItem[];
}

export function TeacherClassroomDetailClient({
  userEmail,
  fullName,
  isActive,
  initialMatrix,
  pendingEnrollments,
}: TeacherClassroomDetailClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"sheet" | "pending">("sheet");
  const [threshold, setThreshold] = useState<number>(
    initialMatrix.min_attendance_pct
  );
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Schedule Class form state
  const [schedDate, setSchedDate] = useState("");
  const [schedStart, setSchedStart] = useState("");
  const [schedEnd, setSchedEnd] = useState("");
  const [schedTopic, setSchedTopic] = useState("");
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Classroom Notification form state
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [sendingNotif, setSendingNotif] = useState(false);

  async function handleCopyCode() {
    await navigator.clipboard.writeText(initialMatrix.classroom_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSaveThreshold() {
    setErrorMessage(null);
    setSavingThreshold(true);
    try {
      const res = await fetch(`/api/classrooms/${initialMatrix.classroom_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ min_attendance_pct: threshold }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to update threshold.");
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Network error updating threshold.");
    } finally {
      setSavingThreshold(false);
    }
  }

  async function handleToggleRecord(
    sessionId: string,
    studentId: string,
    nextStatus: 0 | 1
  ) {
    setErrorMessage(null);
    const res = await fetch("/api/attendance/override", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: sessionId,
        student_id: studentId,
        status: nextStatus,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setErrorMessage(data.error ?? "Failed to update attendance cell.");
      return;
    }
    router.refresh();
  }

  async function handleEnrollmentDecision(
    studentId: string,
    status: "APPROVED" | "REJECTED"
  ) {
    setBusyStudentId(studentId);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/teacher/enrollments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: initialMatrix.classroom_id,
          studentId,
          status,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMessage(data.error ?? "Failed to update enrollment.");
        return;
      }
      router.refresh();
    } finally {
      setBusyStudentId(null);
    }
  }

  async function handleScheduleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSavingSchedule(true);
    try {
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroom_id: initialMatrix.classroom_id,
          scheduled_date: schedDate,
          start_time: schedStart,
          end_time: schedEnd,
          topic: schedTopic,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to schedule class.");
        return;
      }
      setSchedDate("");
      setSchedStart("");
      setSchedEnd("");
      setSchedTopic("");
      setStatusMessage(data.message ?? "Class scheduled.");
      router.refresh();
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleNotificationSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSendingNotif(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_scope: "CLASSROOM",
          classroom_id: initialMatrix.classroom_id,
          title: notifTitle,
          message: notifMessage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to send announcement.");
        return;
      }
      setNotifTitle("");
      setNotifMessage("");
      setStatusMessage("Announcement sent to enrolled students.");
    } finally {
      setSendingNotif(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <DashboardHeader
          role="TEACHER"
          fullName={fullName}
          userEmail={userEmail}
          actions={
            <button
              type="button"
              disabled={!isActive}
              onClick={() => setAttendanceModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Take Attendance
            </button>
          }
        />

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <div className="space-y-1">
            <Link
              href="/dashboard/teacher"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Classrooms
            </Link>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              {initialMatrix.subject_code} — {initialMatrix.subject_name}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatAcademicYearSemester(
                initialMatrix.academic_year,
                initialMatrix.semester_term
              )}{" "}
              · {initialMatrix.stream_name}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5">
              <span className="text-xs text-slate-500">Code:</span>
              <code className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                {initialMatrix.classroom_code}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="minThresholdInput"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Min %:
              </label>
              <input
                id="minThresholdInput"
                type="number"
                min={0}
                max={100}
                step={1}
                value={threshold}
                onChange={(e) =>
                  setThreshold(
                    Math.max(0, Math.min(100, Number(e.target.value) || 0))
                  )
                }
                className="w-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={savingThreshold}
                onClick={() => void handleSaveThreshold()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingThreshold ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save
              </button>
            </div>
          </div>
        </div>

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

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab("sheet")}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === "sheet"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            Attendance Sheet
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === "pending"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <UserCheck className="w-4 h-4" />
            Pending Student Approvals
            {pendingEnrollments.length > 0 && (
              <span className="rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 px-2 py-0.5 text-xs font-bold">
                {pendingEnrollments.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === "sheet" ? (
          <AttendanceSpreadsheet
            matrix={initialMatrix}
            minAttendancePct={threshold}
            editable
            enableWhatsApp
            onToggleRecord={handleToggleRecord}
          />
        ) : pendingEnrollments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
            No pending student requests for this classroom.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingEnrollments.map((item) => {
              const isBusy = busyStudentId === item.student_id;
              return (
                <div
                  key={item.student_id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {item.full_name}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <div>Roll: {item.class_roll_no}</div>
                      <div>Reg: {item.registration_no}</div>
                      <div>Admit Card: {item.admit_card_no}</div>
                      <div>
                        {formatAcademicYearSemester(
                          item.academic_year,
                          item.semester_term
                        )}
                      </div>
                      <div>{item.stream_name}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleEnrollmentDecision(
                          item.student_id,
                          "REJECTED"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/60 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleEnrollmentDecision(
                          item.student_id,
                          "APPROVED"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Approve
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Schedule Class & Classroom Announcement Forms */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleScheduleSubmit}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <CalendarPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Schedule Class
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  required
                  value={schedStart}
                  onChange={(e) => setSchedStart(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  value={schedEnd}
                  onChange={(e) => setSchedEnd(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Topic (Optional)
              </label>
              <input
                type="text"
                value={schedTopic}
                onChange={(e) => setSchedTopic(e.target.value)}
                placeholder="e.g. Deadlocks & Semaphores"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSchedule}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {savingSchedule && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Schedule & Notify
              </button>
            </div>
          </form>

          <form
            onSubmit={handleNotificationSubmit}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Push Classroom Notification
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Title
              </label>
              <input
                type="text"
                required
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="e.g. Lab Assignment Deadline"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Message
              </label>
              <textarea
                rows={2}
                required
                value={notifMessage}
                onChange={(e) => setNotifMessage(e.target.value)}
                placeholder="Write an announcement for all approved students in this classroom..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingNotif}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-60 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {sendingNotif && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Send Announcement
              </button>
            </div>
          </form>
        </section>
      </div>

      {attendanceModalOpen && (
        <TeacherAttendanceModal
          isOpen={attendanceModalOpen}
          classroomId={initialMatrix.classroom_id}
          subjectCode={initialMatrix.subject_code}
          subjectName={initialMatrix.subject_name}
          onClose={() => setAttendanceModalOpen(false)}
          onEnded={() => router.refresh()}
        />
      )}
    </main>
  );
}
