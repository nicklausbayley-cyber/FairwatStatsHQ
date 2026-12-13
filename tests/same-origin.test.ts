import assert from "node:assert/strict";
import test from "node:test";
import { isSameOriginRequest } from "../lib/auth/same-origin";
import { isCourseLibraryOrigin } from "../lib/course-library/origin";

function req(origin: string | null, host: string, opts: {
  requestUrl?: string;
  protocol?: string;
  fetchSite?: string;
} = {}) {
  return new Request(opts.requestUrl ?? "http://localhost:3000/api/team-selection", {
    method: "POST",
    headers: {
      host,
      ...(origin ? { origin } : {}),
      ...(opts.protocol ? { "x-forwarded-proto": opts.protocol } : {}),
      ...(opts.fetchSite ? { "sec-fetch-site": opts.fetchSite } : {})
    }
  });
}

test("valid same-origin request survives Next localhost URL normalization", () => {
  assert.equal(isSameOriginRequest(req("http://127.0.0.1:3000", "127.0.0.1:3000")), true);
});

test("Vercel HTTPS host and forwarded protocol are matched", () => {
  assert.equal(isSameOriginRequest(req("https://app.example.com", "app.example.com", {
    requestUrl: "http://localhost:3000/api/team-selection",
    protocol: "https",
    fetchSite: "same-origin"
  })), true);
});

test("malicious origins and malformed headers are rejected", () => {
  assert.equal(isSameOriginRequest(req("https://attacker.invalid", "app.example.com", { protocol: "https" })), false);
  assert.equal(isSameOriginRequest(req("http://app.example.com", "app.example.com", { protocol: "https" })), false);
  assert.equal(isSameOriginRequest(req(null, "app.example.com")), false);
  assert.equal(isSameOriginRequest(req("null", "app.example.com")), false);
  assert.equal(isSameOriginRequest(req("https://app.example.com/path", "app.example.com", { protocol: "https" })), false);
  assert.equal(isSameOriginRequest(req("http://127.0.0.1:3000", "127.0.0.1:3000", { fetchSite: "cross-site" })), false);
});

const previewEnv = {
  NODE_ENV: "development",
  GOLFCOURSE_LIBRARY_ENABLED: "1",
  CODESPACES: "true",
  CODESPACE_NAME: "example-codespace",
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev"
};
const previewOrigin = "https://example-codespace-3000.app.github.dev";
function proxied(origin: string | null, overrides: Record<string, string | null> = {}) {
  const headers = new Headers({
    host: "localhost:3000",
    "x-forwarded-proto": "http",
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "same-origin",
    "sec-fetch-dest": "empty",
    "content-type": "application/json",
    "x-fshq-course-library": "1"
  });
  if (origin !== null) headers.set("origin", origin);
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  return new Request("http://localhost:3000/api/course-library", { method: "POST", headers });
}

test("course library accepts authenticated-browser-compatible same-origin metadata despite a rewritten proxy host", () => {
  assert.equal(isSameOriginRequest(proxied(previewOrigin)), false);
  assert.equal(isCourseLibraryOrigin(proxied(previewOrigin), previewEnv), true);
  assert.equal(isCourseLibraryOrigin(proxied("https://example-codespace-3001.app.github.dev"), {
    NODE_ENV: "development", GOLFCOURSE_LIBRARY_ENABLED: "1"
  }), true);
  assert.equal(isCourseLibraryOrigin(req("http://127.0.0.1:3000", "127.0.0.1:3000"), {}), true);
});

test("development proxy exception rejects opaque/malformed origins and cross-origin browser contexts", () => {
  for (const origin of [null, "null", "http://example-codespace-3000.app.github.dev",
    previewOrigin + "/path", previewOrigin + "@attacker.invalid"]) {
    assert.equal(isCourseLibraryOrigin(proxied(origin), previewEnv), false, String(origin));
  }
  for (const headers of [
    {"sec-fetch-site": "cross-site"}, {"sec-fetch-site": "same-site"}, {"sec-fetch-site": "none"},
    {"sec-fetch-mode": "cors"}, {"sec-fetch-mode": "navigate"}, {"sec-fetch-dest": "document"},
    {"x-fshq-course-library": null}, {"content-type": "text/plain"}
  ] as Array<Record<string, string | null>>) assert.equal(isCourseLibraryOrigin(proxied(previewOrigin, headers), previewEnv), false);
});

test("if fetch metadata is absent the exact trusted configured origin is required", () => {
  const missing = {"sec-fetch-site": null, "sec-fetch-mode": null, "sec-fetch-dest": null};
  assert.equal(isCourseLibraryOrigin(proxied(previewOrigin, missing), previewEnv), true);
  assert.equal(isCourseLibraryOrigin(proxied("https://different-codespace-3000.app.github.dev", missing), previewEnv), false);
  assert.equal(isCourseLibraryOrigin(proxied("https://example-codespace-3001.app.github.dev", missing), previewEnv), false);
  assert.equal(isCourseLibraryOrigin(proxied("https://attacker.invalid", {...missing, "x-forwarded-host": "attacker.invalid"}), previewEnv), false);
  assert.equal(isCourseLibraryOrigin(proxied(previewOrigin, missing), {NODE_ENV: "development", GOLFCOURSE_LIBRARY_ENABLED: "1"}), false);
  assert.equal(isCourseLibraryOrigin(proxied("https://preview.example.invalid", missing), {...previewEnv, GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN: "https://preview.example.invalid"}), true);
  assert.equal(isCourseLibraryOrigin(proxied("https://preview.example.invalid", {...missing, "sec-fetch-site":"cross-site"}), {...previewEnv, GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN: "https://preview.example.invalid"}), false);
});

test("proxy exception is development-only, explicitly enabled, and route-specific", () => {
  for (const env of [{}, {...previewEnv, NODE_ENV:"production"}, {...previewEnv, GOLFCOURSE_LIBRARY_ENABLED:"0"}]) {
    assert.equal(isCourseLibraryOrigin(proxied(previewOrigin), env), false);
  }
  assert.equal(isSameOriginRequest(proxied(previewOrigin)), false);
});

test("Codespaces loopback HTTP origin with HTTPS forwarding matches the observed proxy request", () => {
  const request = proxied("http://localhost:3000", {"x-forwarded-proto": "https"});
  assert.equal(isSameOriginRequest(request), false);
  assert.equal(isCourseLibraryOrigin(request, previewEnv), true);
  assert.equal(isCourseLibraryOrigin(request, {...previewEnv, NODE_ENV: "production"}), false);
  assert.equal(isCourseLibraryOrigin(request, {...previewEnv, GOLFCOURSE_LIBRARY_ENABLED: "0"}), false);
  assert.equal(isCourseLibraryOrigin(request, {...previewEnv, CODESPACES: "false"}), false);
});

test("rewritten loopback exception requires matching host, local port and full same-origin browser proof", () => {
  for (const [origin, overrides] of [
    ["http://localhost:3001", {"host": "localhost:3001"}],
    ["http://localhost:3000", {"host": "attacker.invalid"}],
    ["http://attacker.invalid:3000", {"host": "attacker.invalid:3000"}],
    ["http://localhost:3000/path", {}],
    ["http://localhost:3000", {"sec-fetch-site": "cross-site"}],
    ["http://localhost:3000", {"sec-fetch-site": null}],
    ["http://localhost:3000", {"sec-fetch-mode": "cors"}],
    ["http://localhost:3000", {"sec-fetch-mode": null}],
    ["http://localhost:3000", {"sec-fetch-dest": null}],
    ["http://localhost:3000", {"x-fshq-course-library": null}],
    ["http://localhost:3000", {"content-type": "text/plain"}]
  ] as Array<[string, Record<string, string | null>]>) {
    assert.equal(isCourseLibraryOrigin(proxied(origin, {"x-forwarded-proto": "https", ...overrides}), previewEnv), false);
  }
});
