import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const code = (searchParams.get("code") ?? "").trim().toUpperCase();

    if (!/^[A-Z0-9]{8}$/.test(code)) {
      return NextResponse.json(
        { error: "Department ID code must be 8 alphanumeric characters." },
        { status: 400 }
      );
    }

    const { data: department, error } = await supabase
      .from("departments")
      .select("id, dept_code, college_name, university_name, department_name")
      .eq("dept_code", code)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Failed to look up department." },
        { status: 500 }
      );
    }

    if (!department) {
      return NextResponse.json(
        { error: "No department found with that 8-digit code." },
        { status: 404 }
      );
    }

    return NextResponse.json({ department });
  } catch (error) {
    console.error("Department lookup error:", error);
    return NextResponse.json(
      { error: "Unexpected error looking up department." },
      { status: 500 }
    );
  }
}
