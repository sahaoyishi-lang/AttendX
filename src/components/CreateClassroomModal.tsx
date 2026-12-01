"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Loader2,
  Lock,
  Search,
  X,
} from "lucide-react";
import {
  ACADEMIC_YEAR_OPTIONS,
  SEMESTER_TERM_OPTIONS,
  formatAcademicYearSemester,
} from "@/lib/onboarding/validation";

interface CreateClassroomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

interface DepartmentLookup {
  id: string;
  dept_code: string;
  college_name: string;
  university_name: string;
  department_name: string;
}

export function CreateClassroomModal({
  isOpen,
  onClose,
  onCreated,
}: CreateClassroomModalProps) {
  const [deptCode, setDeptCode] = useState("");
  const [lockedDept, setLockedDept] = useState<DepartmentLookup | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const [collegeName, setCollegeName] = useState("");
  const [universityName, setUniversityName] = useState("");
  const [departmentName, setDepartmentName] = useState("");

  const [streamOption, setStreamOption] = useState<
    "SAME_AS_DEPARTMENT" | "OTHER"
  >("SAME_AS_DEPARTMENT");
  const [customStreamName, setCustomStreamName] = useState("");
  const [academicYear, setAcademicYear] = useState<number>(1);
  const [semesterTerm, setSemesterTerm] = useState<1 | 2>(1);
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectName, setSubjectName] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleLookupCode(codeToLookup?: string) {
    const normalized = (codeToLookup ?? deptCode).trim().toUpperCase();
    if (normalized.length !== 8) {
      setErrorMessage("Enter an 8-character Department ID code to look up.");
      return;
    }

    setErrorMessage(null);
    setLookupLoading(true);
    try {
      const res = await fetch(
        `/api/departments/lookup?code=${encodeURIComponent(normalized)}`
      );
      const data = (await res.json().catch(() => ({}))) as {
        department?: DepartmentLookup;
        error?: string;
      };

      if (!res.ok || !data.department) {
        setLockedDept(null);
        setErrorMessage(
          data.error ?? "No department found for that 8-digit code."
        );
        return;
      }

      setLockedDept(data.department);
      setDeptCode(data.department.dept_code);
      setCollegeName(data.department.college_name);
      setUniversityName(data.department.university_name);
      setDepartmentName(data.department.department_name);
    } catch {
      setErrorMessage("Failed to verify Department ID code.");
    } finally {
      setLookupLoading(false);
    }
  }

  function handleUnlockManual() {
    setLockedDept(null);
    setDeptCode("");
    setCollegeName("");
    setUniversityName("");
    setDepartmentName("");
    setErrorMessage(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);

    if (streamOption === "OTHER" && !customStreamName.trim()) {
      setErrorMessage("Please enter the custom Stream Name.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deptCode: lockedDept ? lockedDept.dept_code : "",
          collegeName,
          universityName,
          departmentName,
          streamOption,
          customStreamName,
          academicYear,
          semesterTerm,
          subjectCode,
          subjectName,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to create classroom.");
        return;
      }

      onCreated();
      onClose();
    } catch {
      setErrorMessage("Network error while creating classroom.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-classroom-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-5 my-8">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <h2
            id="create-classroom-title"
            className="text-lg font-bold text-slate-900 dark:text-slate-50"
          >
            Create a Classroom
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Fast Path: 8-digit Department ID Code */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="deptCode"
                className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                Fast Path: HoD 8-Digit Department ID Code (Optional)
              </label>
              {lockedDept && (
                <button
                  type="button"
                  onClick={handleUnlockManual}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Enter manually instead
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <input
                id="deptCode"
                type="text"
                value={deptCode}
                readOnly={Boolean(lockedDept)}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
                  setDeptCode(val);
                  if (val.length === 8) {
                    void handleLookupCode(val);
                  }
                }}
                maxLength={8}
                placeholder="e.g. CSE84K2P"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {!lockedDept && (
                <button
                  type="button"
                  onClick={() => void handleLookupCode()}
                  disabled={lookupLoading || deptCode.length !== 8}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  {lookupLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Verify
                </button>
              )}
            </div>

            {lockedDept && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Department verified and locked.
              </div>
            )}
          </div>

          {/* Institution Fields (Locked if deptCode verified, editable for manual fallback) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="modalCollegeName"
                className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                College Name
                {lockedDept && <Lock className="w-3.5 h-3.5 text-slate-400" />}
              </label>
              <input
                id="modalCollegeName"
                type="text"
                required
                readOnly={Boolean(lockedDept)}
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                placeholder="College Name"
                className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                  lockedDept
                    ? "border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 cursor-not-allowed"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="modalUniversityName"
                className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Affiliated University
                {lockedDept && <Lock className="w-3.5 h-3.5 text-slate-400" />}
              </label>
              <input
                id="modalUniversityName"
                type="text"
                required
                readOnly={Boolean(lockedDept)}
                value={universityName}
                onChange={(e) => setUniversityName(e.target.value)}
                placeholder="University Name"
                className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                  lockedDept
                    ? "border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 cursor-not-allowed"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                }`}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modalDepartmentName"
              className="flex items-center gap-1 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Department Name
              {lockedDept && <Lock className="w-3.5 h-3.5 text-slate-400" />}
            </label>
            <input
              id="modalDepartmentName"
              type="text"
              required
              readOnly={Boolean(lockedDept)}
              value={departmentName}
              onChange={(e) => setDepartmentName(e.target.value)}
              placeholder="e.g. Computer Science & Engineering"
              className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                lockedDept
                  ? "border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 cursor-not-allowed"
                  : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              }`}
            />
          </div>

          {/* Stream & Year/Sem */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="modalStreamOption"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Stream Name
              </label>
              <select
                id="modalStreamOption"
                value={streamOption}
                onChange={(e) =>
                  setStreamOption(
                    e.target.value as "SAME_AS_DEPARTMENT" | "OTHER"
                  )
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="SAME_AS_DEPARTMENT">Same as department</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            {streamOption === "OTHER" && (
              <div>
                <label
                  htmlFor="modalCustomStream"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Custom Stream Name
                </label>
                <input
                  id="modalCustomStream"
                  type="text"
                  required
                  value={customStreamName}
                  onChange={(e) => setCustomStreamName(e.target.value)}
                  placeholder="e.g. Data Science"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="modalAcademicYear"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Academic Year
              </label>
              <select
                id="modalAcademicYear"
                value={academicYear}
                onChange={(e) => setAcademicYear(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {ACADEMIC_YEAR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modalSemesterTerm"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Semester
              </label>
              <select
                id="modalSemesterTerm"
                value={semesterTerm}
                onChange={(e) =>
                  setSemesterTerm(Number(e.target.value) as 1 | 2)
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {SEMESTER_TERM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 rounded-xl px-3 py-2">
            Term:{" "}
            <span className="font-semibold">
              {formatAcademicYearSemester(academicYear, semesterTerm)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="modalSubjectCode"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Subject Code
              </label>
              <input
                id="modalSubjectCode"
                type="text"
                required
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                placeholder="e.g. CS501"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm uppercase text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="modalSubjectName"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Subject / Course Name
              </label>
              <input
                id="modalSubjectName"
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g. Operating Systems"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-5 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Classroom
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
