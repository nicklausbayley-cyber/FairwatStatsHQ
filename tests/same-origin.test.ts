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
  CODESPACES: "true",
  CODESPACE_NAME: "example-codespace",
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev"
};
const previewOrigin = "https://example-codespace-3000.app.github.dev";
function proxied(origin: string | null, fetchSite: string | undefined = "same-origin") {
  return req(origin, "localhost:3000", { protocol: "http", fetchSite });
}

test("course library accepts the exact Codespaces HTTPS origin behind a local HTTP proxy", () => {
  assert.equal(isSameOriginRequest(proxied(previewOrigin)), false);
  assert.equal(isCourseLibraryOrigin(proxied(previewOrigin), previewEnv), true);
  assert.equal(isCourseLibraryOrigin(proxied("https://example-codespace-3001.app.github.dev"), { ...previewEnv, PORT: "3001" }), true);
  assert.equal(isCourseLibraryOrigin(req("http://127.0.0.1:3000", "127.0.0.1:3000"), {}), true);
});

test("Codespaces exception rejects other origins, ports, schemes and cross-site browser requests", () => {
  for (const origin of [
    null, "null", "https://different-codespace-3000.app.github.dev",
    "https://example-codespace-3001.app.github.dev",
    "https://example-codespace-3000.app.github.dev.attacker.invalid",
    "https://attacker.invalid", "http://example-codespace-3000.app.github.dev",
    previewOrigin + "/path", previewOrigin + "@attacker.invalid"
  ]) {
    assert.equal(isCourseLibraryOrigin(proxied(origin), previewEnv), false, String(origin));
  }
  for (const fetchSite of ["same-site", "cross-site", "none", ""]) {
    assert.equal(isCourseLibraryOrigin(proxied(previewOrigin, fetchSite), previewEnv), false, fetchSite);
  }
});

test("Codespaces exception is development-only and requires trusted server configuration", () => {
  for (const env of [
    {}, { ...previewEnv, NODE_ENV: "production" }, { ...previewEnv, CODESPACES: "false" },
    { ...previewEnv, CODESPACE_NAME: undefined },
    { ...previewEnv, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: undefined },
    { ...previewEnv, PORT: "3000/other" }, { ...previewEnv, PORT: "65536" }
  ]) assert.equal(isCourseLibraryOrigin(proxied(previewOrigin), env), false);
});
