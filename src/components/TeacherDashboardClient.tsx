"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Loader2,
  Plus,
  UserCheck,
  X,
} from "lucide-react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { CreateClassroomModal } from "@/components/CreateClassroomModal";
import { formatAcademicYearSemester } from "@/lib/onboarding/validation";

export interface TeacherClassroomItem {
  id: string;
  classroom_code: string;
  stream_name: string;
  academic_year: number;
  semester_term: number;
  subject_code: string;
  subject_name: string;
  is_active: boolean;
  department: {
    college_name: string;
    university_name: string;
    department_name: string;
  } | null;
}

export interface PendingEnrollmentItem {
  classroom_id: string;
  student_id: string;
  status: string;
  requested_at: string;
  classroom_code: string;
  subject_code: string;
  subject_name: string;
  full_name: string;
  email: string;
  class_roll_no: string;
  registration_no: string;
  admit_card_no: string;
  academic_year: number;
  semester_term: number;
  stream_name: string;
}

export interface DeviceResetRequestItem {
  student_id: string;
  full_name: string;
  email: string;
  requested_at: string;
}

interface TeacherDashboardClientProps {
  userEmail: string;
  fullName: string;
  classrooms: TeacherClassroomItem[];
  pendingEnrollments: PendingEnrollmentItem[];
  deviceResets: DeviceResetRequestItem[];
}

export function TeacherDashboardClient({
  userEmail,
  fullName,
  classrooms,
  pendingEnrollments,
  deviceResets,
}: TeacherDashboardClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  async function handleCopy(code: string) {
    await navigator.clipboard.writeText(code);
    setCopiedId(code);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleEnrollmentDecision(
    classroomId: string,
    studentId: string,
    status: "APPROVED" | "REJECTED"
  ) {
    const key = `${classroomId}:${studentId}`;
    setBusyKey(key);
    setBannerError(null);
    try {
      const res = await fetch("/api/teacher/enrollments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classroomId, studentId, status }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setBannerError(data.error ?? "Failed to update student request.");
        return;
      }

      router.refresh();
    } catch {
      setBannerError("Network error while updating enrollment.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeviceResetDecision(
    studentId: string,
    action: "APPROVE" | "REJECT"
  ) {
    setBusyKey(`reset:${studentId}`);
    setBannerError(null);
    try {
      const res = await fetch("/api/webauthn/reset-request", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setBannerError(data.error ?? "Failed to process device reset.");
        return;
      }
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <DashboardHeader
          role="TEACHER"
          fullName={fullName}
          userEmail={userEmail}
          actions={
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create a Classroom
            </button>
          }
        />

        {bannerError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {bannerError}
          </div>
        )}

        {/* Classrooms Grid */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Your Classrooms ({classrooms.length})
          </h2>

          {classrooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No classrooms yet. Click <strong>Create a Classroom</strong> to
              generate your 8-digit Classroom ID code.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {classrooms.map((c) => {
                const pendingCount = pendingEnrollments.filter(
                  (p) => p.classroom_id === c.id
                ).length;
                return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        {c.subject_code}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {c.subject_name}
                      </h3>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          c.is_active
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        }`}
                      >
                        {c.is_active ? (
                          <>
                            <Check className="w-3 h-3" /> Active
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3" /> Pending HoD
                          </>
                        )}
                      </span>
                      {pendingCount > 0 && (
                        <span className="inline-flex items-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 px-2 py-0.5 text-[11px] font-semibold">
                          {pendingCount} pending student{pendingCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                    <div>
                      {formatAcademicYearSemester(
                        c.academic_year,
                        c.semester_term
                      )}{" "}
                      · {c.stream_name}
                    </div>
                    {c.department && (
                      <div className="truncate">
                        {c.department.department_name} ·{" "}
                        {c.department.college_name}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(c.classroom_code)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-mono font-bold tracking-wider text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {c.classroom_code}
                      <Copy className="w-3 h-3" />
                      {copiedId === c.classroom_code && (
                        <span className="text-[10px] font-sans text-emerald-600 dark:text-emerald-400">
                          Copied
                        </span>
                      )}
                    </button>
                    <Link
                      href={`/dashboard/teacher/classroom/${c.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Open Classroom
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Pending Student Enrollment Requests */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pending Student Requests ({pendingEnrollments.length})
            </h2>
          </div>

          {pendingEnrollments.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
              No pending student enrollment requests right now.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingEnrollments.map((item) => {
                const key = `${item.classroom_id}:${item.student_id}`;
                const isBusy = busyKey === key;
                return (
                  <div
                    key={key}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                          {item.full_name}
                        </span>
                        <span className="rounded-md bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          {item.subject_code} — {item.subject_name}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <div>
                          <span className="font-medium text-slate-500">
                            Roll No:
                          </span>{" "}
                          {item.class_roll_no}
                        </div>
                        <div>
                          <span className="font-medium text-slate-500">
                            Reg No:
                          </span>{" "}
                          {item.registration_no}
                        </div>
                        <div>
                          <span className="font-medium text-slate-500">
                            Admit Card:
                          </span>{" "}
                          {item.admit_card_no}
                        </div>
                        <div>
                          <span className="font-medium text-slate-500">
                            Term:
                          </span>{" "}
                          {formatAcademicYearSemester(
                            item.academic_year,
                            item.semester_term
                          )}
                        </div>
                        <div>
                          <span className="font-medium text-slate-500">
                            Stream:
                          </span>{" "}
                          {item.stream_name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleEnrollmentDecision(
                            item.classroom_id,
                            item.student_id,
                            "REJECTED"
                          )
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
                          void handleEnrollmentDecision(
                            item.classroom_id,
                            item.student_id,
                            "APPROVED"
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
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
        </section>

        {/* Device Reset Requests */}
        {deviceResets.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Device Reset Requests ({deviceResets.length})
            </h2>
            <div className="space-y-2.5">
              {deviceResets.map((req) => {
                const isBusy = busyKey === `reset:${req.student_id}`;
                return (
                  <div
                    key={req.student_id}
                    className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {req.full_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {req.email} · Requested passkey reset for a new phone
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleDeviceResetDecision(
                            req.student_id,
                            "REJECT"
                          )
                        }
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleDeviceResetDecision(
                            req.student_id,
                            "APPROVE"
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        {isBusy && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        Approve Device Reset
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <CreateClassroomModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => router.refresh()}
      />
    </main>
  );
}
