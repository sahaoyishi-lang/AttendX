import { NextResponse } from "next/server";
import {
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getRedis } from "@/lib/redis";
import { getWebAuthnConfig } from "@/lib/webauthn/config";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";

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

    const body = (await request.json().catch(() => null)) as {
      response?: RegistrationResponseJSON;
    } | null;

    if (!body?.response) {
      return NextResponse.json(
        { error: "Missing WebAuthn registration response." },
        { status: 400 }
      );
    }

    const redis = getRedis();
    const challengeKey = `webauthn:reg:${user.id}`;
    const expectedChallenge = await redis.get<string>(challengeKey);

    if (!expectedChallenge) {
      return NextResponse.json(
        { error: "Passkey registration challenge expired. Please try again." },
        { status: 400 }
      );
    }

    const { rpID, origin } = getWebAuthnConfig(request);

    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "Passkey verification failed." },
        { status: 400 }
      );
    }

    const { credential } = verification.registrationInfo;
    const publicKeyBase64Url = Buffer.from(credential.publicKey).toString(
      "base64url"
    );

    const admin = createAdminClient();
    const { data: updatedUser, error: updateError } = await admin
      .from("users")
      .update({
        webauthn_credential_id: credential.id,
        webauthn_public_key: publicKeyBase64Url,
      })
      .eq("id", user.id)
      .select("role")
      .single();

    if (updateError || !updatedUser) {
      return NextResponse.json(
        { error: updateError?.message || "Failed to save passkey binding." },
        { status: 500 }
      );
    }

    await redis.del(challengeKey);

    return NextResponse.json({
      verified: true,
      redirectTo: getDashboardPathForRole(updatedUser.role as UserRole),
    });
  } catch (error) {
    console.error("WebAuthn register-verify error:", error);
    return NextResponse.json(
      { error: "Failed to verify passkey registration." },
      { status: 500 }
    );
  }
}
