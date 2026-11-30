import { z } from "zod";

export const GENDER_OPTIONS = [
  "Male",
  "Female",
  "Other",
  "Prefer not to say",
] as const;

export const COUNTRY_CODES = [
  { code: "+91", label: "India (+91)" },
  { code: "+1", label: "USA / Canada (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+61", label: "Australia (+61)" },
  { code: "+65", label: "Singapore (+65)" },
  { code: "+971", label: "UAE (+971)" },
] as const;

export const ACADEMIC_YEAR_OPTIONS = [
  { value: 1, label: "1st Year" },
  { value: 2, label: "2nd Year" },
  { value: 3, label: "3rd Year" },
  { value: 4, label: "4th Year" },
] as const;

export const SEMESTER_TERM_OPTIONS = [
  { value: 1, label: "1st Sem" },
  { value: 2, label: "2nd Sem" },
] as const;

export function formatAcademicYearSemester(
  academicYear: number,
  semesterTerm: number
): string {
  const yearLabel =
    ACADEMIC_YEAR_OPTIONS.find((y) => y.value === academicYear)?.label ??
    `${academicYear}th Year`;
  const semLabel =
    SEMESTER_TERM_OPTIONS.find((s) => s.value === semesterTerm)?.label ??
    `${semesterTerm}th Sem`;
  return `${yearLabel} ${semLabel}`;
}

const nonEmptyTrimmed = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be at most ${max} characters.`);

const commonFields = {
  fullName: nonEmptyTrimmed("Full Name", 120),
  gender: z.enum(GENDER_OPTIONS, {
    error: "Please select a valid gender.",
  }),
  countryCode: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, "Invalid country code."),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^\d{7,15}$/, "Phone number must be 7 to 15 digits."),
};

const hodSchema = z.object({
  ...commonFields,
  role: z.literal("HOD"),
  collegeName: nonEmptyTrimmed("College Name", 150),
  universityName: nonEmptyTrimmed("Affiliated University Name", 150),
  departmentName: nonEmptyTrimmed("Department Name", 120),
});

const teacherSchema = z.object({
  ...commonFields,
  role: z.literal("TEACHER"),
});

const studentBaseSchema = z.object({
  ...commonFields,
  role: z.literal("STUDENT"),
  collegeName: nonEmptyTrimmed("College Name", 150),
  universityName: nonEmptyTrimmed("Affiliated University Name", 150),
  departmentName: nonEmptyTrimmed("Department Name", 120),
  streamOption: z.enum(["SAME_AS_DEPARTMENT", "OTHER"]),
  customStreamName: z.string().trim().max(120).optional().default(""),
  academicYear: z.number().int().min(1).max(4),
  semesterTerm: z.union([z.literal(1), z.literal(2)]),
  classRollNo: nonEmptyTrimmed("Class Roll Number", 50),
  registrationNo: nonEmptyTrimmed("College Registration Number", 80),
  admitCardNo: nonEmptyTrimmed("Student ID / Admit Card Roll Number", 80),
});

export const onboardingSchema = z
  .discriminatedUnion("role", [hodSchema, teacherSchema, studentBaseSchema])
  .superRefine((data, ctx) => {
    if (
      data.role === "STUDENT" &&
      data.streamOption === "OTHER" &&
      data.customStreamName.trim().length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["customStreamName"],
        message: "Stream Name is required when 'Other' is selected.",
      });
    }
  });

export type OnboardingPayload = z.infer<typeof onboardingSchema>;

export function computeNormalizedSlug(
  collegeName: string,
  universityName: string,
  departmentName: string
): string {
  const normalize = (value: string) =>
    value.trim().toLowerCase().replace(/\s+/g, " ");
  return `${normalize(collegeName)}|${normalize(universityName)}|${normalize(departmentName)}`.slice(
    0,
    450
  );
}
