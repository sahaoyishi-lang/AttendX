import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getWebAuthnConfig } from "@/lib/webauthn/config";

const CHALLENGE_TTL_SECONDS = 300;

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
    const { data: profile, error: profileError } = await admin
      .from("users")
      .select("id, full_name, email, webauthn_credential_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json(
        { error: profileError.message || "Failed to load user profile." },
        { status: 500 }
      );
    }

    if (!profile) {
      return NextResponse.json(
        { error: "Complete profile creation before binding a passkey." },
        { status: 404 }
      );
    }

    if (profile.webauthn_credential_id) {
      return NextResponse.json(
        { error: "A passkey is already bound to this account." },
        { status: 409 }
      );
    }

    const { rpName, rpID } = getWebAuthnConfig(request);

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: profile.email,
      userDisplayName: profile.full_name,
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
      preferredAuthenticatorType: "localDevice",
    });

    const redis = getRedis();
    await redis.set(`webauthn:reg:${user.id}`, options.challenge, {
      ex: CHALLENGE_TTL_SECONDS,
    });

    return NextResponse.json(options);
  } catch (error) {
    console.error("WebAuthn register-options error:", error);
    return NextResponse.json(
      { error: "Failed to initialize passkey registration." },
      { status: 500 }
    );
  }
}
