import { isSameOriginRequest } from "../auth/same-origin";

type PreviewEnvironment = {
  NODE_ENV?: string;
  CODESPACES?: string;
  CODESPACE_NAME?: string;
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN?: string;
  PORT?: string;
};

/**
 * Codespaces terminates public HTTPS before proxying to the local dev server.
 * Use the exact public origin derived from trusted environment configuration,
 * never a wildcard or a client-supplied forwarded host. Keep this exception
 * limited to the development-only library and same-origin browser fetches.
 */
export function isCourseLibraryOrigin(
  request: Request,
  env: PreviewEnvironment
): boolean {
  if (isSameOriginRequest(request)) return true;
  if (env.NODE_ENV !== "development" || env.CODESPACES !== "true") return false;
  if (request.headers.get("sec-fetch-site") !== "same-origin") return false;

  const name = env.CODESPACE_NAME;
  const domain = env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  const port = env.PORT || "3000";
  if (!name || !domain || !/^[a-z0-9-]+$/i.test(name)) return false;
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain)) return false;
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return false;

  const expected = `https://${name}-${Number(port)}.${domain}`.toLowerCase();
  return request.headers.get("origin") === expected;
}
