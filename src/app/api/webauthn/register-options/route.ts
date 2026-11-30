import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getWebAuthnConfig } from "@/lib/webauthn/config";

const CHALLENGE_TTL_SECONDS = 300;

export async function POST() {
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

    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id, full_name, email, webauthn_credential_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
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

    const { rpName, rpID } = getWebAuthnConfig();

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
