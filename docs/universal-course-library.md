# Universal Course Library — Stage 1 (development preview)

A read-only, authenticated course browser at `/course-library` that works for team staff and players. No team courses, events, rounds, Supabase tables, or existing workflows are modified. No data is persisted; the preview holds normalized reference data in the page only. The credential is read only by the server-side wrapper. Never expose it via NEXT_PUBLIC_* or put it in Git.

## Codespaces verification

1. Ensure the repository Codespaces secret GOLFCOURSE_API_KEY is present (test -n; do not print it).
2. Fetch and switch to feature/universal-course-library, with a clean working tree.
3. Run `GOLFCOURSE_LIBRARY_ENABLED=1 pnpm dev`.
4. Sign in with a demo coach; open /course-library. Search Coyote Crossing; select Tan in both rating categories, select front/back/full, and compare par, yards, rating, slope and hole numbers against the scorecard. Search Battle Ground; if no results, explicitly click the compact-name retry. Try Deer Track and confirm state/city distinguish courses. Repeat with a demo player.
5. Run `pnpm test:insights` and `pnpm exec tsc --noEmit`. Tests use synthetic records and mocked fetch only; they do not consume API quota.

The route requires valid current-team authentication and same-origin POST. In the explicitly enabled development preview only, the browser sends a same-origin-mode JSON fetch and an application-specific header. The route accepts matching browser fetch metadata even when Codespaces rewrites Host/protocol. It rejects cross-site contexts, opaque origins, and missing markers. If metadata is stripped, the exact trusted HTTPS origin from CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN and PORT (default 3000), or an explicit GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN, is required. Never derive an allowed origin from forwarded host headers. For troubleshooting, the development terminal logs only selected origin metadata on rejection; no cookies, credentials or request body. To override the exact preview origin, set GOLFCOURSE_LIBRARY_PREVIEW_ORIGIN to the HTTPS address shown in the browser, without a path or trailing slash. No background prefetch or typeahead provider calls, no retry without user action. Each submitted search and detail lookup makes one call. The development process caps attempts at 25 per UTC day and spaces requests by a second; this is a best-effort local guard, not a distributed limiter or a guarantee of quota remaining after terminal calls or restarts. The provider enforces the actual free-plan 35-request daily quota. No deployed environment is enabled, even if a key is accidentally present.

## Normalized reusable record

Course identity is (provider, providerCourseId), NOT club/address/name. Men's/women's rated tee variants remain distinct, including shared names. Provider supplies ordered holes and no durable tee ID in the observed response. Preview keys are local to a response. Snapshot selection copies holes and appropriate rating fields, preserves back-nine numbers 10–18, supports true nine-hole layouts, leaves absent rating/yardage/handicap null, and rejects structurally inconsistent par/count/yardage. Ratings are not official handicap calculations. Provider inaccuracies still require comparison to published scorecards.

## Durable library plan (not yet applied)

Before persisting or importing, obtain written commercial, caching and cross-school reuse permission; evaluate source refresh/retention and termination rules. Once approved, add provider-neutral course reference and immutable tee-version/snapshot records (provider ID, rating category, tee name, ordered layout, source timestamp/hash, full/front/back ratings). Deduplicate exact versions, retain original snapshots for rounds/events, and avoid treating response index as permanent identity. Link existing team course records through optional reference IDs or materialize a team-local selection without rewriting historical rounds. Use server-controlled writes, explicit RLS/grants, authenticated reads restricted to authorized teams/users, and cross-team regression tests. No shared player or team information in reference data. A production rollout requires a persistent global quota limiter, security/DB verification, licensing confirmation, provider plan decision and explicit approval.

Stages 2 and 3: coach event setup and player round submission integration. Off-season scoring remains a separate feature and requires season classification and analytics isolation.
