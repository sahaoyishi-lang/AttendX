"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Loader2, MapPin, StopCircle, Users, X } from "lucide-react";

interface TeacherAttendanceModalProps {
  isOpen: boolean;
  classroomId: string;
  subjectCode: string;
  subjectName: string;
  onClose: () => void;
  onEnded: () => void;
}

export function TeacherAttendanceModal({
  isOpen,
  classroomId,
  subjectCode,
  subjectName,
  onClose,
  onEnded,
}: TeacherAttendanceModalProps) {
  const [phase, setPhase] = useState<"gps" | "live" | "ending" | "error">("gps");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [code, setCode] = useState<string>("");
  const [qrPayload, setQrPayload] = useState<string>("");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(15);
  const [presentCount, setPresentCount] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollCode = useCallback(async (sid: string) => {
    const res = await fetch(
      `/api/attendance/code?session_id=${encodeURIComponent(sid)}`
    );
    const data = (await res.json().catch(() => ({}))) as {
      code?: string;
      qr_payload?: string;
      seconds_remaining?: number;
      present_count?: number;
      error?: string;
    };

    if (!res.ok || !data.code || !data.qr_payload) {
      throw new Error(data.error ?? "Failed to refresh attendance code.");
    }

    setCode(data.code);
    setQrPayload(data.qr_payload);
    setSecondsRemaining(data.seconds_remaining ?? 15);
    setPresentCount(data.present_count ?? 0);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    if (!navigator.geolocation) {
      queueMicrotask(() => {
        if (!cancelled) {
          setPhase("error");
          setErrorMessage("Geolocation is not supported by this browser.");
        }
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (cancelled) return;
        try {
          const startRes = await fetch("/api/attendance/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              classroom_id: classroomId,
              teacher_lat: position.coords.latitude,
              teacher_lng: position.coords.longitude,
            }),
          });
          const startData = (await startRes.json().catch(() => ({}))) as {
            session_id?: string;
            error?: string;
          };

          if (!startRes.ok || !startData.session_id) {
            throw new Error(
              startData.error ?? "Could not start live attendance session."
            );
          }

          if (cancelled) return;
          setSessionId(startData.session_id);
          await pollCode(startData.session_id);
          if (!cancelled) {
            setPhase("live");
          }
        } catch (err) {
          if (!cancelled) {
            setPhase("error");
            setErrorMessage(
              err instanceof Error
                ? err.message
                : "Failed to start live attendance."
            );
          }
        }
      },
      (geoErr) => {
        if (cancelled) return;
        setPhase("error");
        setErrorMessage(
          geoErr.message ||
            "Location permission is required to anchor the 25m classroom geofence."
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    return () => {
      cancelled = true;
    };
  }, [classroomId, isOpen, pollCode]);

  useEffect(() => {
    if (!isOpen || phase !== "live" || !sessionId) return;

    const countdownInterval = setInterval(() => {
      setSecondsRemaining((prev) => (prev <= 1 ? 15 : prev - 1));
    }, 1000);

    const pollInterval = setInterval(() => {
      void pollCode(sessionId).catch(() => {
        // Keep current view; next tick retries
      });
    }, 2000);

    return () => {
      clearInterval(countdownInterval);
      clearInterval(pollInterval);
    };
  }, [isOpen, phase, pollCode, sessionId]);

  if (!isOpen) return null;

  async function handleEndAttendance() {
    if (!sessionId) {
      onClose();
      return;
    }

    setPhase("ending");
    try {
      const res = await fetch("/api/attendance/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to end session.");
      }

      onEnded();
      onClose();
    } catch (err) {
      setPhase("error");
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to end session."
      );
    }
  }

  const progressPct = Math.max(0, Math.min(100, (secondsRemaining / 15) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div>
            <span className="text-xs font-semibold uppercase text-indigo-600 dark:text-indigo-400">
              {subjectCode}
            </span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              {subjectName} — Live Attendance
            </h2>
          </div>
          {phase !== "live" && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {phase === "gps" && (
          <div className="py-10 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <MapPin className="w-6 h-6 animate-pulse" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Acquiring High-Accuracy Classroom GPS...
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Please allow location access to anchor the 25m geofence.
            </p>
          </div>
        )}

        {phase === "error" && (
          <div className="space-y-4 py-4">
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300">
              {errorMessage}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {(phase === "live" || phase === "ending") && (
          <div className="space-y-5">
            <div className="flex justify-center bg-white p-4 rounded-2xl border border-slate-200">
              <QRCodeSVG value={qrPayload} size={232} level="M" />
            </div>

            <div className="text-center space-y-2">
              <div className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                6-Digit Rotating Code
              </div>
              <div className="text-4xl font-mono font-extrabold tracking-[0.25em] text-indigo-600 dark:text-indigo-400">
                {code}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Refreshing in {secondsRemaining}s</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <Users className="w-3.5 h-3.5" />
                  {presentCount} Present
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-1000 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              disabled={phase === "ending"}
              onClick={() => void handleEndAttendance()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 px-5 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {phase === "ending" ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Finalizing Absentees...
                </>
              ) : (
                <>
                  <StopCircle className="w-4 h-4" />
                  End Attendance
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
