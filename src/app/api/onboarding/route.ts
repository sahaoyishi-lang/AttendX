import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole } from "@/lib/auth/routing";
import {
  computeNormalizedSlug,
  onboardingSchema,
} from "@/lib/onboarding/validation";

const DEPT_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function generateDepartmentCode(length = 8): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += DEPT_CODE_ALPHABET[crypto.randomInt(0, DEPT_CODE_ALPHABET.length)];
  }
  return code;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user || !user.email) {
      return NextResponse.json(
        { error: "You must be signed in to complete onboarding." },
        { status: 401 }
      );
    }

    const { data: existingUser } = await supabase
      .from("users")
      .select("id, role")
      .eq("id", user.id)
      .maybeSingle();

    if (existingUser) {
      return NextResponse.json(
        {
          error: "Profile already exists for this account.",
          redirectTo: getDashboardPathForRole(existingUser.role),
        },
        { status: 409 }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = onboardingSchema.safeParse(rawBody);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Invalid onboarding details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const phone = `${data.countryCode}${data.phoneNumber}`;

    const { error: userInsertError } = await supabase.from("users").insert({
      id: user.id,
      role: data.role,
      full_name: data.fullName,
      gender: data.gender,
      email: user.email,
      phone,
    });

    if (userInsertError) {
      return NextResponse.json(
        { error: userInsertError.message || "Failed to create user profile." },
        { status: 400 }
      );
    }

    if (data.role === "TEACHER") {
      return NextResponse.json({
        success: true,
        role: "TEACHER",
        redirectTo: "/dashboard/teacher",
      });
    }

    if (data.role === "HOD") {
      const normalizedSlug = computeNormalizedSlug(
        data.collegeName,
        data.universityName,
        data.departmentName
      );

      let deptCode = "";
      let deptInsertError: { code?: string; message?: string } | null = null;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        deptCode = generateDepartmentCode(8);
        const { error } = await supabase.from("departments").insert({
          dept_code: deptCode,
          hod_id: user.id,
          college_name: data.collegeName,
          university_name: data.universityName,
          department_name: data.departmentName,
          normalized_slug: normalizedSlug,
        });

        if (!error) {
          deptInsertError = null;
          break;
        }

        deptInsertError = error;
        // Retry only if dept_code collided; if normalized_slug collided, stop immediately.
        if (error.code === "23505" && error.message?.includes("normalized_slug")) {
          break;
        }
        if (error.code !== "23505") {
          break;
        }
      }

      if (deptInsertError) {
        try {
          await createAdminClient().from("users").delete().eq("id", user.id);
        } catch {
          // Best-effort cleanup if service role key is unavailable
        }

        const isDuplicateSlug =
          deptInsertError.code === "23505" &&
          deptInsertError.message?.includes("normalized_slug");

        return NextResponse.json(
          {
            error: isDuplicateSlug
              ? "A department with this College, University, and Department name is already registered."
              : deptInsertError.message || "Failed to create department.",
          },
          { status: isDuplicateSlug ? 409 : 400 }
        );
      }

      return NextResponse.json({
        success: true,
        role: "HOD",
        deptCode,
        redirectTo: "/dashboard/hod",
      });
    }

    // STUDENT
    const streamName =
      data.streamOption === "SAME_AS_DEPARTMENT"
        ? data.departmentName
        : data.customStreamName.trim();

    const { error: studentInsertError } = await supabase
      .from("student_profiles")
      .insert({
        user_id: user.id,
        college_name: data.collegeName,
        university_name: data.universityName,
        department_name: data.departmentName,
        stream_name: streamName,
        academic_year: data.academicYear,
        semester_term: data.semesterTerm,
        class_roll_no: data.classRollNo,
        registration_no: data.registrationNo,
        admit_card_no: data.admitCardNo,
      });

    if (studentInsertError) {
      try {
        await createAdminClient().from("users").delete().eq("id", user.id);
      } catch {
        // Best-effort cleanup if service role key is unavailable
      }
      return NextResponse.json(
        {
          error:
            studentInsertError.message || "Failed to create student profile.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      role: "STUDENT",
      requiresWebAuthn: true,
      redirectTo: "/dashboard/student",
    });
  } catch (error) {
    console.error("Onboarding API error:", error);
    return NextResponse.json(
      { error: "Unexpected error while saving your profile." },
      { status: 500 }
    );
  }
}
