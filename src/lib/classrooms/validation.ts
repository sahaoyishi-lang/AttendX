import { z } from "zod";

const trimmedRequired = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const createClassroomSchema = z
  .object({
    deptCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{8}$/, "Department ID code must be 8 alphanumeric characters.")
      .optional()
      .or(z.literal("")),
    collegeName: z.string().trim().max(150).optional().default(""),
    universityName: z.string().trim().max(150).optional().default(""),
    departmentName: z.string().trim().max(120).optional().default(""),
    streamOption: z.enum(["SAME_AS_DEPARTMENT", "OTHER"]),
    customStreamName: z.string().trim().max(120).optional().default(""),
    academicYear: z.number().int().min(1).max(4),
    semesterTerm: z.union([z.literal(1), z.literal(2)]),
    subjectCode: trimmedRequired("Subject Code", 30).transform((v) =>
      v.toUpperCase()
    ),
    subjectName: trimmedRequired("Subject / Course Name", 120),
  })
  .superRefine((data, ctx) => {
    const hasCode = Boolean(data.deptCode && data.deptCode.length === 8);
    if (!hasCode) {
      if (!data.collegeName.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["collegeName"],
          message: "College Name is required when Department ID code is not used.",
        });
      }
      if (!data.universityName.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["universityName"],
          message:
            "Affiliated University Name is required when Department ID code is not used.",
        });
      }
      if (!data.departmentName.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["departmentName"],
          message:
            "Department Name is required when Department ID code is not used.",
        });
      }
    }

    if (data.streamOption === "OTHER" && !data.customStreamName.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["customStreamName"],
        message: "Stream Name is required when 'Other' is selected.",
      });
    }
  });

export const joinClassroomSchema = z.object({
  classroomCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8}$/, "Classroom ID code must be 8 alphanumeric characters."),
});

export const hodTeacherApproveSchema = z.object({
  teacherId: z.string().uuid("Invalid teacher ID."),
  departmentId: z.string().uuid("Invalid department ID.").optional(),
  action: z.enum(["APPROVE", "REJECT"]),
});

export const hodTeacherRevokeSchema = z.object({
  teacherId: z.string().uuid("Invalid teacher ID."),
  departmentId: z.string().uuid("Invalid department ID.").optional(),
  status: z.enum(["REVOKED", "APPROVED"]).optional().default("REVOKED"),
});

export const teacherEnrollmentActionSchema = z.object({
  classroomId: z.string().uuid("Invalid classroom ID."),
  studentId: z.string().uuid("Invalid student ID."),
  status: z.enum(["APPROVED", "REJECTED"]),
});
