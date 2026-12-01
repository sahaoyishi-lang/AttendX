import crypto from "node:crypto";

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const STEP_MS = 15_000;

/**
 * Computes the current 15-second time step.
 */
export function getTimeStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / STEP_MS);
}

/**
 * Generates a deterministic 6-character uppercase alphanumeric HMAC-SHA256 code
 * for a given session secret seed and 15-second time step.
 */
export function generateHmacCodeForStep(
  secretSeed: string,
  step: number
): string {
  const hmac = crypto
    .createHmac("sha256", secretSeed)
    .update(String(step))
    .digest();

  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[hmac[i] % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Returns the current 6-character code and seconds remaining until next refresh.
 */
export function getCodeWindowInfo(
  secretSeed: string,
  nowMs = Date.now()
): { code: string; secondsRemaining: number; step: number } {
  const step = getTimeStep(nowMs);
  const code = generateHmacCodeForStep(secretSeed, step);
  const elapsedInStepMs = nowMs % STEP_MS;
  const secondsRemaining = Math.max(
    1,
    Math.ceil((STEP_MS - elapsedInStepMs) / 1000)
  );
  return { code, secondsRemaining, step };
}

/**
 * Verifies a 6-character code against both the current and immediately
 * preceding 15-second window (30s total grace window).
 */
export function verifyHmacCode(
  secretSeed: string,
  submittedCode: string,
  nowMs = Date.now()
): boolean {
  const normalized = submittedCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalized)) {
    return false;
  }

  const currentStep = getTimeStep(nowMs);
  const candidateA = Buffer.from(
    generateHmacCodeForStep(secretSeed, currentStep),
    "utf8"
  );
  const candidateB = Buffer.from(
    generateHmacCodeForStep(secretSeed, currentStep - 1),
    "utf8"
  );
  const inputBuf = Buffer.from(normalized, "utf8");

  return (
    crypto.timingSafeEqual(inputBuf, candidateA) ||
    crypto.timingSafeEqual(inputBuf, candidateB)
  );
}
