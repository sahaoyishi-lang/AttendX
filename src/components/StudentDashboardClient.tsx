"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  PlusCircle,
  QrCode,
  Smartphone,
  XCircle,
} from "lucide-react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StudentScannerModal } from "@/components/StudentScannerModal";
import { formatAcademicYearSemester } from "@/lib/onboarding/validation";

export interface StudentEnrollmentItem {
  status: "PENDING" | "APPROVED" | "REJECTED";
  classroom_id: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  stream_name: string;
  academic_year: number;
  semester_term: number;
  department_name: string;
  college_name: string;
}

export interface UpcomingScheduleItem {
  id: string;
  classroom_id: string;
  subject_code: string;
  subject_name: string;
  scheduled_date: string;
  start_time: string;
  end_time: string | null;
  topic: string | null;
}

export interface StudentNotificationItem {
  id: string;
  target_scope: string;
  title: string;
  message: string;
  created_at: string;
}

interface StudentDashboardClientProps {
  userEmail: string;
  fullName: string;
  currentAcademicYear: number;
  currentSemesterTerm: number;
  enrollments: StudentEnrollmentItem[];
  upcomingSchedules: UpcomingScheduleItem[];
  notifications: StudentNotificationItem[];
}

export function StudentDashboardClient({
  userEmail,
  fullName,
  currentAcademicYear,
  currentSemesterTerm,
  enrollments,
  upcomingSchedules,
  notifications,
}: StudentDashboardClientProps) {
  const router = useRouter();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [classroomCode, setClassroomCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [isRequestingReset, setIsRequestingReset] = useState(false);
  const [isPromoting, setIsPromoting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleJoinClassroom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const normalized = classroomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(normalized)) {
      setErrorMessage("Please enter a valid 8-character Classroom ID code.");
      return;
    }

    setIsJoining(true);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classroomCode: normalized }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error ?? "Could not join classroom.");
        return;
      }

      setClassroomCode("");
      setSuccessMessage(
        data.message ?? "Join request sent! Waiting for teacher approval."
      );
      router.refresh();
    } catch {
      setErrorMessage("Network error while joining classroom.");
    } finally {
      setIsJoining(false);
    }
  }

  async function handleRequestDeviceReset() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsRequestingReset(true);
    try {
      const res = await fetch("/api/webauthn/reset-request", {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to request device reset.");
        return;
      }
      setSuccessMessage(
        data.message ?? "Device reset request sent to your teachers."
      );
    } finally {
      setIsRequestingReset(false);
    }
  }

  async function handlePromoteSemester() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsPromoting(true);
    try {
      const res = await fetch("/api/students/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to promote semester.");
        return;
      }
      setSuccessMessage(data.message ?? "Promoted to next semester.");
      router.refresh();
    } finally {
      setIsPromoting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <DashboardHeader
          role="STUDENT"
          fullName={fullName}
          userEmail={userEmail}
        />

        {/* Prominent Scan QR Code CTA at the very top */}
        <section className="rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-700 text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold">Mark Live Attendance</h1>
            <p className="text-sm text-indigo-100">
              Tap Scan QR Code to verify your location, scan the classroom QR or
              enter the 6-digit code, and confirm with your passkey.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 px-6 py-3.5 text-sm font-bold shadow-sm shrink-0 transition-colors cursor-pointer"
          >
            <QrCode className="w-5 h-5" />
            Scan QR Code
          </button>
        </section>

        {/* Join Classroom Card */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              Join a Classroom
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter the 8-digit Classroom ID code shared by your teacher.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              {successMessage}
            </div>
          )}

          <form
            onSubmit={handleJoinClassroom}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={classroomCode}
              onChange={(e) =>
                setClassroomCode(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                )
              }
              maxLength={8}
              placeholder="e.g. CS301X9A"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-mono uppercase tracking-widest text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={isJoining}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {isJoining ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PlusCircle className="w-4 h-4" />
              )}
              Join Classroom
            </button>
          </form>
        </section>

        {/* Upcoming Classes */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming Classes ({upcomingSchedules.length})
            </h2>
          </div>

          {upcomingSchedules.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
              No upcoming scheduled classes.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {upcomingSchedules.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold uppercase text-indigo-600 dark:text-indigo-400">
                      {s.subject_code} — {s.subject_name}
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                      {s.topic || "Scheduled Lecture"}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      {s.scheduled_date}
                    </div>
                    <div>
                      {s.start_time.slice(0, 5)}
                      {s.end_time ? ` – ${s.end_time.slice(0, 5)}` : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* My Classrooms */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            My Classrooms ({enrollments.length})
          </h2>

          {enrollments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              You haven&apos;t joined any classrooms yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enrollments.map((item) => (
                <div
                  key={item.classroom_id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        {item.subject_code} · {item.classroom_code}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {item.subject_name}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        item.status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : item.status === "PENDING"
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                      }`}
                    >
                      {item.status === "APPROVED" && (
                        <CheckCircle2 className="w-3 h-3" />
                      )}
                      {item.status === "PENDING" && (
                        <Clock className="w-3 h-3" />
                      )}
                      {item.status === "REJECTED" && (
                        <XCircle className="w-3 h-3" />
                      )}
                      {item.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {formatAcademicYearSemester(
                      item.academic_year,
                      item.semester_term
                    )}{" "}
                    · {item.stream_name}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.department_name} · {item.college_name}
                    </span>
                    {item.status === "APPROVED" && (
                      <Link
                        href={`/dashboard/student/classroom/${item.classroom_id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                      >
                        View Attendance
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Notifications Feed */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Notifications Feed ({notifications.length})
            </h2>
          </div>

          {notifications.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
              No announcements or broadcasts yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      {n.title}
                    </span>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:text-slate-400">
                      {n.target_scope}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {n.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Account & Device Safeguards */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Device & Academic Controls
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current Term:{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {formatAcademicYearSemester(
                  currentAcademicYear,
                  currentSemesterTerm
                )}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isRequestingReset}
              onClick={() => void handleRequestDeviceReset()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-800 px-3.5 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer disabled:opacity-50"
            >
              {isRequestingReset ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Smartphone className="w-3.5 h-3.5" />
              )}
              Request Device Reset
            </button>
            <button
              type="button"
              disabled={isPromoting}
              onClick={() => void handlePromoteSemester()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isPromoting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowUpCircle className="w-3.5 h-3.5" />
              )}
              Promote Semester
            </button>
          </div>
        </section>
      </div>

      {scannerOpen && (
        <StudentScannerModal
          isOpen={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onMarked={() => router.refresh()}
        />
      )}
    </main>
  );
}
