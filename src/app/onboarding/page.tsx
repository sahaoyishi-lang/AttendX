import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getDashboardPathForRole, type UserRole } from "@/lib/auth/routing";
import { OnboardingFlow } from "@/components/OnboardingFlow";

async function OnboardingContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("users")
    .select("role, webauthn_credential_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role) {
    const role = profile.role as UserRole;
    if (role !== "STUDENT" || profile.webauthn_credential_id) {
      return redirect(getDashboardPathForRole(role));
    }

    return (
      <OnboardingFlow
        userEmail={user.email ?? ""}
        initialStep="webauthn"
      />
    );
  }

  const initialFullName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : "";

  return (
    <OnboardingFlow
      userEmail={user.email ?? ""}
      initialFullName={initialFullName}
      initialStep="profile"
    />
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingContent />
    </Suspense>
  );
}
