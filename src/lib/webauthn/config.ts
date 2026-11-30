export interface WebAuthnConfig {
  rpName: string;
  rpID: string;
  origin: string;
}

/**
 * Returns WebAuthn Relying Party configuration from environment variables.
 */
export function getWebAuthnConfig(): WebAuthnConfig {
  const rpName = process.env.WEBAUTHN_RP_NAME?.trim() || "AttendX";
  const rpID = process.env.WEBAUTHN_RP_ID?.trim() || "localhost";
  const origin =
    process.env.WEBAUTHN_ORIGIN?.trim() ||
    (rpID === "localhost" ? "http://localhost:3000" : `https://${rpID}`);

  return { rpName, rpID, origin };
}
