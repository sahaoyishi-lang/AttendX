import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolvePostLoginRedirect } from "@/lib/auth/routing";

function getSafeRedirectOrigin(request: NextRequest): string {
  const { origin } = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (process.env.NODE_ENV !== "development" && forwardedHost) {
    return `https://${forwardedHost}`;
  }
  return origin;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  const authError = requestUrl.searchParams.get("error_description") || requestUrl.searchParams.get("error");
  const baseOrigin = getSafeRedirectOrigin(request);

  if (authError) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent(authError)}`
    );
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(error.message)}`
      );
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) {
      return NextResponse.redirect(
        `${baseOrigin}/login?error=${encodeURIComponent(error.message)}`
      );
    }
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.redirect(
      `${baseOrigin}/login?error=${encodeURIComponent("Authentication session could not be verified.")}`
    );
  }

  const destination = await resolvePostLoginRedirect(
    createAdminClient(),
    user.id
  );
  return NextResponse.redirect(`${baseOrigin}${destination}`);
}
