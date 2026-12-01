"use client";

import type { ClassroomAttendanceMatrix } from "@/lib/attendance/matrix";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates and downloads an Excel-compatible CSV file from the attendance matrix.
 */
export function exportAttendanceCsv(matrix: ClassroomAttendanceMatrix): void {
  const sessionHeaders = matrix.sessions.map(
    (s) => `${s.session_date} (${s.start_time.slice(0, 5)})`
  );

  const headerRow = [
    "Class Roll No",
    "Student Name",
    ...sessionHeaders,
    "Total Present",
    "Attendance %",
  ]
    .map(escapeCsvCell)
    .join(",");

  const dataRows = matrix.rows.map((row) => {
    const sessionCells = matrix.sessions.map((s) => row.records[s.id] ?? 0);
    return [
      row.class_roll_no,
      row.full_name,
      ...sessionCells,
      `${row.total_present}/${row.total_sessions}`,
      `${row.attendance_pct.toFixed(1)}%`,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  const csvContent = [headerRow, ...dataRows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const safeCode = matrix.subject_code.replace(/[^A-Za-z0-9_-]/g, "_");
  const link = document.createElement("a");
  link.href = url;
  link.download = `AttendX_${safeCode}_Attendance.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
