"use client";

import { useMemo, useState } from "react";
import { flexRender } from "@tanstack/react-table";
import {
  getCoreRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { Download, MessageCircle } from "lucide-react";
import type {
  AttendanceStudentRow,
  ClassroomAttendanceMatrix,
} from "@/lib/attendance/matrix";
import { exportAttendanceCsv } from "@/lib/csvExport";

interface AttendanceSpreadsheetProps {
  matrix: ClassroomAttendanceMatrix;
  minAttendancePct?: number;
  editable?: boolean;
  enableWhatsApp?: boolean;
  onToggleRecord?: (
    sessionId: string,
    studentId: string,
    nextStatus: 0 | 1
  ) => Promise<void>;
}

function sanitizePhoneForWhatsApp(phone: string): string {
  return phone.replace(/\D/g, "");
}

export function AttendanceSpreadsheet({
  matrix,
  minAttendancePct,
  editable = false,
  enableWhatsApp = false,
  onToggleRecord,
}: AttendanceSpreadsheetProps) {
  const threshold = minAttendancePct ?? matrix.min_attendance_pct;
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  const columns = useMemo<LegacyColumnDef<AttendanceStudentRow, unknown>[]>(() => {
    const baseCols: LegacyColumnDef<AttendanceStudentRow, unknown>[] = [
      {
        id: "class_roll_no",
        header: "Class Roll No",
        accessorKey: "class_roll_no",
        cell: (info) => (
          <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
            {String(info.getValue())}
          </span>
        ),
      },
      {
        id: "full_name",
        header: "Student Name",
        accessorKey: "full_name",
        cell: (info) => (
          <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {String(info.getValue())}
          </span>
        ),
      },
    ];

    const sessionCols: LegacyColumnDef<AttendanceStudentRow, unknown>[] =
      matrix.sessions.map((session) => ({
        id: `session_${session.id}`,
        header: () => (
          <div className="text-center leading-tight">
            <div>{session.session_date}</div>
            <div className="text-[10px] font-normal text-slate-400">
              {session.start_time.slice(0, 5)}
            </div>
          </div>
        ),
        accessorFn: (row) => row.records[session.id] ?? 0,
        cell: (info) => {
          const val = (info.getValue() as 0 | 1) ?? 0;
          const studentId = info.row.original.student_id;
          const cellKey = `${session.id}:${studentId}`;
          const isToggling = togglingKey === cellKey;

          if (!editable || !onToggleRecord) {
            return (
              <div className="text-center font-mono text-xs">
                <span
                  className={
                    val === 1
                      ? "font-bold text-emerald-700 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500"
                  }
                >
                  {val}
                </span>
              </div>
            );
          }

          return (
            <div className="text-center">
              <button
                type="button"
                disabled={isToggling}
                onClick={async () => {
                  setTogglingKey(cellKey);
                  try {
                    await onToggleRecord(
                      session.id,
                      studentId,
                      val === 1 ? 0 : 1
                    );
                  } finally {
                    setTogglingKey(null);
                  }
                }}
                title="Click to toggle 1 / 0"
                className={`w-7 h-7 rounded-md font-mono text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                  val === 1
                    ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {val}
              </button>
            </div>
          );
        },
      }));

    const summaryCols: LegacyColumnDef<AttendanceStudentRow, unknown>[] = [
      {
        id: "total_present",
        header: "Total Present",
        accessorFn: (row) => `${row.total_present}/${row.total_sessions}`,
        cell: (info) => (
          <div className="text-center font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
            {String(info.getValue())}
          </div>
        ),
      },
      {
        id: "attendance_pct",
        header: "Attendance %",
        accessorKey: "attendance_pct",
        cell: (info) => {
          const pct = Number(info.getValue());
          const isBelow = pct < threshold;
          return (
            <div className="text-center">
              <span
                className={`inline-block rounded-md px-2.5 py-1 font-mono text-xs font-bold ${
                  isBelow
                    ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300"
                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                }`}
              >
                {pct.toFixed(1)}%
              </span>
            </div>
          );
        },
      },
    ];

    if (enableWhatsApp) {
      summaryCols.push({
        id: "whatsapp",
        header: "WhatsApp",
        accessorKey: "phone",
        cell: (info) => {
          const row = info.row.original;
          const cleanPhone = sanitizePhoneForWhatsApp(row.phone);
          if (!cleanPhone) {
            return <span className="text-xs text-slate-400">—</span>;
          }
          const text = encodeURIComponent(
            `Hi ${row.full_name}, regarding ${matrix.subject_code} (${matrix.subject_name}): your current attendance is ${row.attendance_pct.toFixed(1)}% (minimum required: ${threshold}%).`
          );
          return (
            <div className="text-center">
              <a
                href={`https://wa.me/${cleanPhone}?text=${text}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-950 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Chat
              </a>
            </div>
          );
        },
      });
    }

    return [...baseCols, ...sessionCols, ...summaryCols];
  }, [
    editable,
    enableWhatsApp,
    matrix.sessions,
    matrix.subject_code,
    matrix.subject_name,
    onToggleRecord,
    threshold,
    togglingKey,
  ]);

  const table = useLegacyTable({
    data: matrix.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {matrix.subject_code} — {matrix.subject_name}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {matrix.rows.length} student{matrix.rows.length === 1 ? "" : "s"} ·{" "}
            {matrix.sessions.length} session
            {matrix.sessions.length === 1 ? "" : "s"} · Threshold: {threshold}%
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportAttendanceCsv(matrix)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export .CSV
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-r last:border-r-0 border-slate-200 dark:border-slate-800 whitespace-nowrap"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  No approved students enrolled yet.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="px-4 py-2.5 border-r last:border-r-0 border-slate-100 dark:border-slate-800/80"
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
