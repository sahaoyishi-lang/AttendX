"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import {
  Camera,
  CheckCircle2,
  Fingerprint,
  Loader2,
  MapPin,
  X,
} from "lucide-react";
import { computeHardwareHash } from "@/lib/security/hardwareHash";

interface StudentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMarked: () => void;
}

interface GpsCoords {
  lat: number;
  lng: number;
  accuracy: number;
}

function safeStopScanner(scanner: Html5Qrcode | null) {
  if (!scanner) return;
  try {
    if (scanner.isScanning) {
      void scanner
        .stop()
        .then(() => {
          try {
            scanner.clear();
          } catch {
            // Ignore clear errors after stop
          }
        })
        .catch(() => {});
    } else {
      scanner.clear();
    }
  } catch {
    // html5-qrcode throws synchronously if not scanning or already cleared
  }
}

export function StudentScannerModal({
  isOpen,
  onClose,
  onMarked,
}: StudentScannerModalProps) {
  const [step, setStep] = useState<
    "gps" | "scan" | "confirm" | "success" | "error"
  >("gps");
  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [code, setCode] = useState<string>("");
  const [manualCode, setManualCode] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    if (!navigator.geolocation) {
      queueMicrotask(() => {
        if (!cancelled) {
          setStep("error");
          setErrorMessage("Geolocation is not supported by this browser.");
        }
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return;
        setSessionId(undefined);
        setCode("");
        setManualCode("");
        setErrorMessage(null);
        setCameraError(null);
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setStep("scan");
      },
      (geoErr) => {
        if (cancelled) return;
        setStep("error");
        setErrorMessage(
          geoErr.message ||
            "Precise location permission is required before scanning."
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || step !== "scan") return;

    let mounted = true;
    let scanner: Html5Qrcode | null = null;

    try {
      scanner = new Html5Qrcode("attendx-qr-reader");
      scannerRef.current = scanner;

      scanner
        .start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (!mounted) return;
            try {
              const parsed = JSON.parse(decodedText) as {
                app?: string;
                sid?: string;
                code?: string;
              };
              if (parsed.app === "attendx" && parsed.sid && parsed.code) {
                setSessionId(parsed.sid);
                setCode(parsed.code.toUpperCase());
                safeStopScanner(scanner);
                setStep("confirm");
              }
            } catch {
              // Ignore non-AttendX QR codes
            }
          },
          () => {
            // Ignore per-frame decode misses
          }
        )
        .then(() => {
          if (!mounted) {
            safeStopScanner(scanner);
          }
        })
        .catch(() => {
          if (mounted) {
            setCameraError(
              "Camera access unavailable. Use the 6-digit manual code input below."
            );
          }
        });
    } catch {
      queueMicrotask(() => {
        if (mounted) {
          setCameraError(
            "Camera access unavailable. Use the 6-digit manual code input below."
          );
        }
      });
    }

    return () => {
      mounted = false;
      safeStopScanner(scanner);
      scannerRef.current = null;
    };
  }, [isOpen, step]);

  if (!isOpen) return null;

  function handleManualSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const normalized = manualCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      setErrorMessage("Enter a valid 6-character alphanumeric code.");
      return;
    }
    setErrorMessage(null);
    setSessionId(undefined);
    setCode(normalized);
    safeStopScanner(scannerRef.current);
    setStep("confirm");
  }

  async function handleMarkAttendance() {
    if (!gps || !code) return;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const hardwareHash = await computeHardwareHash();

      const authOptRes = await fetch("/api/webauthn/auth-options", {
        method: "POST",
      });
      const authOptions = (await authOptRes.json().catch(() => ({}))) as
        | PublicKeyCredentialRequestOptionsJSON
        | { error?: string };

      if (!authOptRes.ok || !("challenge" in authOptions)) {
        throw new Error(
          ("error" in authOptions && authOptions.error) ||
            "Could not initialize passkey verification."
        );
      }

      const assertion = await startAuthentication({
        optionsJSON: authOptions,
      });

      const markRes = await fetch("/api/attendance/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          code,
          student_lat: gps.lat,
          student_lng: gps.lng,
          gps_accuracy: gps.accuracy,
          hardware_hash: hardwareHash,
          assertion,
        }),
      });

      const markData = (await markRes.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!markRes.ok) {
        throw new Error(markData.error ?? "Failed to mark attendance.");
      }

      setStep("success");
      onMarked();
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Passkey verification was cancelled. Please try again."
          : err instanceof Error
            ? err.message
            : "Attendance verification failed.";
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 my-8">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              {step === "gps" && "Location Pre-Check"}
              {step === "scan" && "Scan Attendance QR"}
              {step === "confirm" && "Confirm Attendance"}
              {step === "success" && "Attendance Marked"}
              {step === "error" && "Location Required"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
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

        {step === "gps" && (
          <div className="py-10 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <MapPin className="w-6 h-6 animate-pulse" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Requesting Precise Location...
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Location is verified in memory only and never stored.
            </p>
          </div>
        )}

        {step === "scan" && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
              <div id="attendx-qr-reader" className="w-full min-h-[240px]" />
            </div>

            {cameraError && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {cameraError}
              </p>
            )}

            <form
              onSubmit={handleManualSubmit}
              className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800"
            >
              <label
                htmlFor="manualCodeInput"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Unable to scan? Enter 6-digit code manually
              </label>
              <div className="flex gap-2">
                <input
                  id="manualCodeInput"
                  type="text"
                  maxLength={6}
                  value={manualCode}
                  onChange={(e) =>
                    setManualCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                    )
                  }
                  placeholder="e.g. A9K4P2"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono uppercase tracking-widest text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </form>
          </div>
        )}

        {step === "confirm" && (
          <div className="space-y-5 py-2">
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-1 text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Session Code Ready
              </div>
              <div className="text-2xl font-mono font-bold tracking-widest text-slate-900 dark:text-slate-50">
                {code}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                Tap below to verify your device passkey and mark present.
              </p>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleMarkAttendance()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-6 py-3.5 text-base font-bold text-white transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Verifying Passkey & Location...
                </>
              ) : (
                <>
                  <Fingerprint className="w-5 h-5" />
                  Mark my attendance
                </>
              )}
            </button>
          </div>
        )}

        {step === "success" && (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                You&apos;re Marked Present!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Your binary attendance record (1) has been saved.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-6 py-2.5 text-sm font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        )}

        {step === "error" && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
