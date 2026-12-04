export interface WebAuthnConfig {
  rpName: string;
  rpID: string;
  origin: string;
}

function resolveRequestHostAndOrigin(request?: Request): {
  hostname: string | null;
  origin: string | null;
} {
  if (!request) {
    return { hostname: null, origin: null };
  }

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const rawHost = forwardedHost || request.headers.get("host")?.trim() || null;

  const headerOrigin = request.headers.get("origin")?.trim() || null;
  if (headerOrigin) {
    try {
      const parsed = new URL(headerOrigin);
      return { hostname: parsed.hostname, origin: parsed.origin };
    } catch {
      // Fall back to host header below
    }
  }

  if (!rawHost) {
    return { hostname: null, origin: null };
  }

  const isLocal =
    rawHost.startsWith("localhost") || rawHost.startsWith("127.0.0.1");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (isLocal ? "http" : "https");
  const hostname = rawHost.split(":")[0];

  return {
    hostname,
    origin: `${proto}://${rawHost}`,
  };
}

/**
 * Returns WebAuthn Relying Party configuration, automatically adapting to the
 * active deployment domain if WEBAUTHN_RP_ID is unset or still set to localhost.
 */
export function getWebAuthnConfig(request?: Request): WebAuthnConfig {
  const rpName = process.env.WEBAUTHN_RP_NAME?.trim() || "AttendX";
  const envRpID = process.env.WEBAUTHN_RP_ID?.trim();
  const envOrigin = process.env.WEBAUTHN_ORIGIN?.trim();

  const { hostname: reqHost, origin: reqOrigin } =
    resolveRequestHostAndOrigin(request);
  const isReqLocal =
    !reqHost || reqHost === "localhost" || reqHost === "127.0.0.1";

  // If deployed to a public domain while env still defaults to localhost, prefer the request domain.
  if (!isReqLocal && (!envRpID || envRpID === "localhost")) {
    return {
      rpName,
      rpID: reqHost,
      origin: reqOrigin ?? `https://${reqHost}`,
    };
  }

  const rpID =
    envRpID ||
    reqHost ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    "localhost";
  const origin =
    envOrigin ||
    reqOrigin ||
    (rpID === "localhost" ? "http://localhost:3000" : `https://${rpID}`);

  return { rpName, rpID, origin };
}
