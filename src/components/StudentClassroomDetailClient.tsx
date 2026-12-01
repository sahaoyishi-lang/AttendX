"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { AttendanceSpreadsheet } from "@/components/AttendanceSpreadsheet";
import type { ClassroomAttendanceMatrix } from "@/lib/attendance/matrix";
import { formatAcademicYearSemester } from "@/lib/onboarding/validation";

interface StudentClassroomDetailClientProps {
  userEmail: string;
  fullName: string;
  matrix: ClassroomAttendanceMatrix;
}

export function StudentClassroomDetailClient({
  userEmail,
  fullName,
  matrix,
}: StudentClassroomDetailClientProps) {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <DashboardHeader
          role="STUDENT"
          fullName={fullName}
          userEmail={userEmail}
        />

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1">
          <Link
            href="/dashboard/student"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Student Dashboard
          </Link>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {matrix.subject_code} — {matrix.subject_name}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {formatAcademicYearSemester(
              matrix.academic_year,
              matrix.semester_term
            )}{" "}
            · {matrix.stream_name} · Code: {matrix.classroom_code}
          </p>
        </div>

        <AttendanceSpreadsheet matrix={matrix} />
      </div>
    </main>
  );
}
