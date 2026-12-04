import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getWebAuthnConfig } from "@/lib/webauthn/config";
import { webauthnAuthKey } from "@/lib/attendance/validation";

const AUTH_CHALLENGE_TTL_SECONDS = 120;

export async function POST(request: Request) {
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

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("users")
      .select("role, webauthn_credential_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only students can request attendance passkey challenges." },
        { status: 403 }
      );
    }

    if (!profile.webauthn_credential_id) {
      return NextResponse.json(
        {
          error:
            "No WebAuthn passkey is bound to your account. Complete device binding first.",
        },
        { status: 400 }
      );
    }

    const { rpID } = getWebAuthnConfig(request);
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: [{ id: profile.webauthn_credential_id }],
      userVerification: "required",
    });

    const redis = getRedis();
    await redis.set(webauthnAuthKey(user.id), options.challenge, {
      ex: AUTH_CHALLENGE_TTL_SECONDS,
    });

    return NextResponse.json(options);
  } catch {
    return NextResponse.json(
      { error: "Failed to generate WebAuthn authentication options." },
      { status: 500 }
    );
  }
}
