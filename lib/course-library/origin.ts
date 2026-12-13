import { isSameOriginRequest } from "../auth/same-origin";

type PreviewEnvironment = {
  NODE_ENV?: string;
  GOLFCOURSE_LIBRARY_ENABLED?: string;
  GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN?: string;
  CODESPACES?: string;
  CODESPACE_NAME?: string;
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN?: string;
  PORT?: string;
};

function exactHttpsOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? value : null;
  } catch {
    return null;
  }
}

// Some Codespaces proxy paths rewrite both Origin and Host to the local
// HTTP address while preserving X-Forwarded-Proto: https.
function isRewrittenLoopbackOrigin(request: Request, env: PreviewEnvironment): boolean {
  if (env.CODESPACES !== "true") return false;
  const value = request.headers.get("origin");
  if (!value || request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() !== "https") return false;
  try {
    const url = new URL(value);
    const host = request.headers.get("host")?.trim().toLowerCase();
    const port = env.PORT || "3000";
    return url.protocol === "http:" && url.origin === value &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      url.port === port && url.host.toLowerCase() === host &&
      request.headers.get("sec-fetch-site") === "same-origin" &&
      request.headers.get("sec-fetch-mode") === "same-origin" &&
      request.headers.get("sec-fetch-dest") === "empty";
  } catch {
    return false;
  }
}

function configuredOrigin(env: PreviewEnvironment): string | null {
  const explicit = exactHttpsOrigin(env.GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN?.trim());
  if (explicit) return explicit;
  const name = env.CODESPACE_NAME;
  const domain = env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  const port = env.PORT || "3000";
  if (env.CODESPACES !== "true" || !name || !domain || !/^[a-z0-9-]+$/i.test(name)) return null;
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain)) return null;
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return null;
  return exactHttpsOrigin(`https://${name}-${Number(port)}.${domain}`.toLowerCase());
}

/**
 * Keep the ordinary origin guard for normal hosting. In the opted-in
 * development-only course library, a forwarded browser request can have
 * rewritten Host/protocol headers. The UI explicitly uses fetch with
 * mode:"same-origin" and a custom header; a cross-origin browser cannot
 * send that request as same-origin or forge Sec-Fetch-* metadata.
 * This route has no CORS allowance and never writes team data.
 * Never trust X-Forwarded-Host as the source of an allowed origin.
 */
export function isCourseLibraryOrigin(request: Request, env: PreviewEnvironment): boolean {
  if (isSameOriginRequest(request)) return true;
  if (env.NODE_ENV !== "development" || env.GOLFCOURSE_LIBRARY_ENABLED !== "1") return false;

  const origin = exactHttpsOrigin(request.headers.get("origin"));
  const rewrittenLoopback = isRewrittenLoopbackOrigin(request, env);
  if ((!origin && !rewrittenLoopback) || request.method !== "POST") return false;
  if (request.headers.get("x-fshq-course-library") !== "1") return false;
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return false;

  const site = request.headers.get("sec-fetch-site");
  const mode = request.headers.get("sec-fetch-mode");
  const dest = request.headers.get("sec-fetch-dest");
  // An explicit cross-origin/non-fetch context is never accepted.
  if (site && site !== "same-origin") return false;
  if (mode && mode !== "same-origin") return false;
  if (dest && dest !== "empty") return false;

  // Modern browser proof does not depend on the Codespaces proxy headers
  // or on a particular forwarded port/domain configuration.
  if (site === "same-origin" && mode === "same-origin" && dest === "empty") return true;

  // If the proxy strips fetch metadata, require the exact trusted origin
  // from server configuration, along with the JSON/custom-header checks.
  return origin !== null && origin === configuredOrigin(env);
}

export function courseLibraryOriginDiagnostic(request: Request, env: PreviewEnvironment) {
  const header = (name: string) => request.headers.get(name)?.slice(0, 180) ?? null;
  return {
    revision: "loopback-v2",
    development: env.NODE_ENV === "development",
    enabled: env.GOLFCOURSE_LIBRARY_ENABLED === "1",
    codespaces: env.CODESPACES === "true",
    configuredPort: env.PORT || "3000",
    rewrittenLoopback: isRewrittenLoopbackOrigin(request, env),
    method: request.method,
    contentType: header("content-type"),
    origin: header("origin"),
    host: header("host"),
    forwardedProto: header("x-forwarded-proto"),
    fetchSite: header("sec-fetch-site"),
    fetchMode: header("sec-fetch-mode"),
    fetchDest: header("sec-fetch-dest"),
    previewMarkerPresent: request.headers.get("x-fshq-course-library") === "1",
    configuredOrigin: configuredOrigin(env)
  };
}
