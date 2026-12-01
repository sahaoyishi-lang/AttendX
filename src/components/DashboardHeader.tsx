import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { SignOutButton } from "@/components/SignOutButton";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";

interface DashboardHeaderProps {
  role: UserRole;
  fullName: string;
  userEmail: string;
  actions?: ReactNode;
}

const ROLE_LABELS: Record<UserRole, string> = {
  HOD: "HoD",
  TEACHER: "Teacher",
  STUDENT: "Student",
};

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  HOD: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
  TEACHER:
    "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
  STUDENT:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
};

export function DashboardHeader({
  role,
  fullName,
  userEmail,
  actions,
}: DashboardHeaderProps) {
  return (
    <header className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-xs">
      <div className="flex items-center gap-3.5">
        <Link
          href={getDashboardPathForRole(role)}
          className="inline-flex items-center gap-2 text-slate-900 dark:text-slate-50 font-bold text-lg tracking-tight hover:opacity-90"
        >
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-600 text-white">
            <ShieldCheck className="w-5 h-5" />
          </span>
          AttendX
        </Link>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${ROLE_BADGE_STYLES[role]}`}
        >
          {ROLE_LABELS[role]}
        </span>
        <div className="hidden md:block text-xs text-slate-500 dark:text-slate-400 border-l border-slate-200 dark:border-slate-800 pl-3">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {fullName}
          </span>{" "}
          · {userEmail}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {actions}
        <SignOutButton />
      </div>
    </header>
  );
}
