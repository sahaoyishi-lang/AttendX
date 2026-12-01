"use client";

function getWebGLUnmaskedRenderer(): string {
  if (typeof document === "undefined") {
    return "unknown";
  }

  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl || !("getExtension" in gl)) {
      return "unknown";
    }

    const webgl = gl as WebGLRenderingContext;
    const debugInfo = webgl.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const renderer = webgl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === "string" && renderer.trim()) {
        return renderer.trim();
      }
    }

    const fallback = webgl.getParameter(webgl.RENDERER);
    return typeof fallback === "string" && fallback.trim()
      ? fallback.trim()
      : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Computes a deterministic SHA-256 hardware fingerprint that remains consistent
 * across Chrome, Brave, and Edge on the same physical device.
 */
export async function computeHardwareHash(): Promise<string> {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    throw new Error("Web Crypto API is required to generate hardware hash.");
  }

  const width = window.screen?.width ?? 0;
  const height = window.screen?.height ?? 0;
  const dpr = window.devicePixelRatio ?? 1;
  const cores = navigator.hardwareConcurrency ?? 0;
  const platform = navigator.platform || "unknown";
  const renderer = getWebGLUnmaskedRenderer();

  const raw = `${width}x${height}|${dpr}|${cores}|${platform}|${renderer}`;
  const encoded = new TextEncoder().encode(raw);
  const digest = await window.crypto.subtle.digest("SHA-256", encoded);

  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
