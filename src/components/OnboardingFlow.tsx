"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Copy,
  Fingerprint,
  GraduationCap,
  Loader2,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { SignOutButton } from "@/components/SignOutButton";
import {
  ACADEMIC_YEAR_OPTIONS,
  COUNTRY_CODES,
  GENDER_OPTIONS,
  SEMESTER_TERM_OPTIONS,
  formatAcademicYearSemester,
  onboardingSchema,
} from "@/lib/onboarding/validation";
import type { UserRole } from "@/lib/auth/routing";

interface OnboardingFlowProps {
  userEmail: string;
  initialFullName?: string;
  initialStep?: "profile" | "webauthn";
}

type StreamOption = "SAME_AS_DEPARTMENT" | "OTHER";

const ROLE_CARDS: {
  value: UserRole;
  title: string;
  subtitle: string;
  icon: typeof GraduationCap;
}[] = [
  {
    value: "STUDENT",
    title: "Student",
    subtitle: "Mark verified attendance and track your percentage.",
    icon: GraduationCap,
  },
  {
    value: "TEACHER",
    title: "Teacher",
    subtitle: "Teach across one or multiple colleges as faculty.",
    icon: UserCheck,
  },
  {
    value: "HOD",
    title: "Head of Department (HoD)",
    subtitle: "Create your department and govern classrooms.",
    icon: Building2,
  },
];

export function OnboardingFlow({
  userEmail,
  initialFullName = "",
  initialStep = "profile",
}: OnboardingFlowProps) {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | "webauthn" | "hod-success">(
    initialStep === "webauthn" ? "webauthn" : 1
  );

  // Common fields
  const [role, setRole] = useState<UserRole>("STUDENT");
  const [fullName, setFullName] = useState(initialFullName);
  const [gender, setGender] = useState<(typeof GENDER_OPTIONS)[number]>("Male");
  const [countryCode, setCountryCode] = useState<string>("+91");
  const [phoneNumber, setPhoneNumber] = useState("");

  // HoD & Student institution fields
  const [collegeName, setCollegeName] = useState("");
  const [universityName, setUniversityName] = useState("");
  const [departmentName, setDepartmentName] = useState("");

  // Student-only fields
  const [streamOption, setStreamOption] = useState<StreamOption>(
    "SAME_AS_DEPARTMENT"
  );
  const [customStreamName, setCustomStreamName] = useState("");
  const [academicYear, setAcademicYear] = useState<number>(1);
  const [semesterTerm, setSemesterTerm] = useState<1 | 2>(1);
  const [classRollNo, setClassRollNo] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [admitCardNo, setAdmitCardNo] = useState("");

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBindingPasskey, setIsBindingPasskey] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdDeptCode, setCreatedDeptCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  function validateStepOne(): boolean {
    if (!fullName.trim()) {
      setErrorMessage("Full Name is required.");
      return false;
    }
    if (!/^\d{7,15}$/.test(phoneNumber.trim())) {
      setErrorMessage("Phone Number must be 7 to 15 digits.");
      return false;
    }
    setErrorMessage(null);
    return true;
  }

  async function submitProfile() {
    setErrorMessage(null);

    const payload =
      role === "TEACHER"
        ? {
            role,
            fullName,
            gender,
            countryCode,
            phoneNumber,
          }
        : role === "HOD"
          ? {
              role,
              fullName,
              gender,
              countryCode,
              phoneNumber,
              collegeName,
              universityName,
              departmentName,
            }
          : {
              role,
              fullName,
              gender,
              countryCode,
              phoneNumber,
              collegeName,
              universityName,
              departmentName,
              streamOption,
              customStreamName,
              academicYear,
              semesterTerm,
              classRollNo,
              registrationNo,
              admitCardNo,
            };

    const parsed = onboardingSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Please check all required fields."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
        deptCode?: string;
        requiresWebAuthn?: boolean;
      };

      if (!response.ok) {
        if (response.status === 409 && result.redirectTo) {
          router.push(result.redirectTo);
          router.refresh();
          return;
        }
        setErrorMessage(result.error ?? "Failed to save profile.");
        return;
      }

      if (role === "TEACHER") {
        router.push(result.redirectTo ?? "/dashboard/teacher");
        router.refresh();
        return;
      }

      if (role === "HOD") {
        setCreatedDeptCode(result.deptCode ?? null);
        setStep("hod-success");
        return;
      }

      // STUDENT -> proceed immediately to WebAuthn passkey binding
      setStep("webauthn");
    } catch {
      setErrorMessage("Network error while saving your profile. Please retry.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStepOneContinue(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!validateStepOne()) return;

    if (role === "TEACHER") {
      await submitProfile();
      return;
    }

    setStep(2);
  }

  async function handleStepTwoSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitProfile();
  }

  async function handleBindPasskey() {
    setErrorMessage(null);
    setIsBindingPasskey(true);

    try {
      const optionsRes = await fetch("/api/webauthn/register-options", {
        method: "POST",
      });
      const optionsData = (await optionsRes.json().catch(() => ({}))) as
        | PublicKeyCredentialCreationOptionsJSON
        | { error?: string };

      if (!optionsRes.ok || !("challenge" in optionsData)) {
        setErrorMessage(
          ("error" in optionsData && optionsData.error) ||
            "Could not start passkey registration."
        );
        return;
      }

      const attestation = await startRegistration({
        optionsJSON: optionsData,
      });

      const verifyRes = await fetch("/api/webauthn/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: attestation }),
      });

      const verifyData = (await verifyRes.json().catch(() => ({}))) as {
        verified?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified) {
        setErrorMessage(
          verifyData.error ?? "Passkey verification failed. Please try again."
        );
        return;
      }

      router.push(verifyData.redirectTo ?? "/dashboard/student");
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Passkey prompt was cancelled or timed out. Please try again to bind your device."
          : err instanceof Error
            ? err.message
            : "Failed to bind passkey.";
      setErrorMessage(message);
    } finally {
      setIsBindingPasskey(false);
    }
  }

  async function handleCopyDeptCode() {
    if (!createdDeptCode) return;
    await navigator.clipboard.writeText(createdDeptCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  const totalSteps = role === "TEACHER" ? 1 : role === "HOD" ? 2 : 3;
  const currentStepNumber =
    step === 1 ? 1 : step === 2 ? 2 : step === "webauthn" ? 3 : 2;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              <ShieldCheck className="w-4 h-4" />
              AttendX Onboarding
              {step !== "hod-success" && (
                <span className="text-slate-400 dark:text-slate-500">
                  · Step {currentStepNumber} of {totalSteps}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1">
              {step === 1 && "Choose Your Role & Profile"}
              {step === 2 &&
                (role === "HOD"
                  ? "Department Registration"
                  : "Academic & Student Details")}
              {step === "webauthn" && "Bind Your Smartphone Passkey"}
              {step === "hod-success" && "Department Created"}
            </h1>
          </div>
          <SignOutButton />
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        {/* STEP 1: Role + Common Fields */}
        {step === 1 && (
          <form onSubmit={handleStepOneContinue} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                Select Role
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {ROLE_CARDS.map((card) => {
                  const Icon = card.icon;
                  const selected = role === card.value;
                  return (
                    <button
                      key={card.value}
                      type="button"
                      onClick={() => {
                        setRole(card.value);
                        setErrorMessage(null);
                      }}
                      className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                        selected
                          ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-2 ring-indigo-600/20"
                          : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 mb-2 ${
                          selected
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      />
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {card.title}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {card.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="fullName"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="gender"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Gender
                </label>
                <select
                  id="gender"
                  value={gender}
                  onChange={(e) =>
                    setGender(e.target.value as (typeof GENDER_OPTIONS)[number])
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {GENDER_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email ID (Read-Only)
              </label>
              <input
                id="email"
                type="email"
                value={userEmail}
                readOnly
                aria-readonly="true"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="phoneNumber"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Phone Number (WhatsApp)
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Country Code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-40 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  id="phoneNumber"
                  type="tel"
                  inputMode="numeric"
                  required
                  value={phoneNumber}
                  onChange={(e) =>
                    setPhoneNumber(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="9876543210"
                  maxLength={15}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {role === "TEACHER" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs text-slate-600 dark:text-slate-400">
                Teachers do not bind to a single college at signup so guest and
                visiting faculty can teach across multiple institutions. You can
                request department authorization from your Teacher Dashboard.
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating Teacher Profile...
                  </>
                ) : role === "TEACHER" ? (
                  <>
                    Complete Setup
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Conditional Fields for HoD or Student */}
        {step === 2 && (
          <form onSubmit={handleStepTwoSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="collegeName"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  College Name
                </label>
                <input
                  id="collegeName"
                  type="text"
                  required
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  placeholder="e.g. Heritage Institute of Technology"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="universityName"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Affiliated University Name
                </label>
                <input
                  id="universityName"
                  type="text"
                  required
                  value={universityName}
                  onChange={(e) => setUniversityName(e.target.value)}
                  placeholder="e.g. MAKAUT"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="departmentName"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Department Name
              </label>
              <input
                id="departmentName"
                type="text"
                required
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                placeholder="e.g. Computer Science & Engineering"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {role === "STUDENT" && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="streamOption"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Stream Name
                    </label>
                    <select
                      id="streamOption"
                      value={streamOption}
                      onChange={(e) =>
                        setStreamOption(e.target.value as StreamOption)
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="SAME_AS_DEPARTMENT">
                        Same as department
                      </option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>

                  {streamOption === "OTHER" && (
                    <div>
                      <label
                        htmlFor="customStreamName"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Specify Stream Name
                      </label>
                      <input
                        id="customStreamName"
                        type="text"
                        required
                        value={customStreamName}
                        onChange={(e) => setCustomStreamName(e.target.value)}
                        placeholder="e.g. AI & Machine Learning"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="academicYear"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Academic Year
                    </label>
                    <select
                      id="academicYear"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                      htmlFor="semesterTerm"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Semester
                    </label>
                    <select
                      id="semesterTerm"
                      value={semesterTerm}
                      onChange={(e) =>
                        setSemesterTerm(Number(e.target.value) as 1 | 2)
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {SEMESTER_TERM_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 px-3.5 py-2 text-xs text-indigo-700 dark:text-indigo-300">
                  Selected Term:{" "}
                  <span className="font-semibold">
                    {formatAcademicYearSemester(academicYear, semesterTerm)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="classRollNo"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Class Roll No.
                    </label>
                    <input
                      id="classRollNo"
                      type="text"
                      required
                      value={classRollNo}
                      onChange={(e) => setClassRollNo(e.target.value)}
                      placeholder="e.g. 42"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="registrationNo"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      College Reg. No.
                    </label>
                    <input
                      id="registrationNo"
                      type="text"
                      required
                      value={registrationNo}
                      onChange={(e) => setRegistrationNo(e.target.value)}
                      placeholder="e.g. REG2024001"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admitCardNo"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Student ID / Admit Card
                    </label>
                    <input
                      id="admitCardNo"
                      type="text"
                      required
                      value={admitCardNo}
                      onChange={(e) => setAdmitCardNo(e.target.value)}
                      placeholder="e.g. ADM100452"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-3">
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setStep(1);
                }}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Profile...
                  </>
                ) : role === "HOD" ? (
                  <>
                    Create Department
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Save & Bind Device
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3 (Student): WebAuthn Passkey Device Binding */}
        {step === "webauthn" && (
          <div className="space-y-6 py-2">
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 p-5 flex items-start gap-4">
              <div className="rounded-xl bg-indigo-600 text-white p-3 shrink-0">
                <Fingerprint className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Hardware Passkey Required
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  To prevent proxy attendance, AttendX binds your student
                  account to this device using your fingerprint, face unlock, or
                  device PIN. Only your public credential is stored.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleBindPasskey}
                disabled={isBindingPasskey}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 px-6 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {isBindingPasskey ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Waiting for Device Passkey...
                  </>
                ) : (
                  <>
                    <Fingerprint className="w-4 h-4" />
                    Bind Device with Passkey
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* HoD Success Screen showing generated 8-character Department ID */}
        {step === "hod-success" && (
          <div className="space-y-6 py-2">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex items-start gap-4">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Your Department is Ready
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Share this 8-character Department ID code with faculty so they
                  can request authorization to create classrooms in your
                  department:
                </p>
                {createdDeptCode && (
                  <div className="flex items-center gap-2 pt-1">
                    <code className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 px-3.5 py-2 text-lg font-mono font-bold tracking-widest text-emerald-700 dark:text-emerald-300">
                      {createdDeptCode}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyDeptCode}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedCode ? "Copied" : "Copy"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  router.push("/dashboard/hod");
                  router.refresh();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                Go to HoD Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
