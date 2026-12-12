import { cleanSearch, isProviderCourseId, normalizeCourse, normalizeSearch } from "./model";

export class CourseProviderError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
export type ProviderRequest = { type: "search"; query: string } | { type: "detail"; id: string };

// No environment lookup here: the server-only wrapper owns the credential.
// An injected fetch implementation permits offline tests without using quota.
export async function fetchCourseProvider(request: ProviderRequest, key: string, fetcher: typeof fetch = fetch) {
  if (!key.trim()) throw new CourseProviderError(503, "Course library is not configured.");
  const url = new URL("https://api.golfcourseapi.com/v1/");
  if (request.type === "search") {
    const query = cleanSearch(request.query);
    if (!query) throw new CourseProviderError(400, "Enter a course name of 3–80 characters.");
    url.pathname += "search";
    url.searchParams.set("search_query", query);
  } else {
    if (!isProviderCourseId(request.id)) throw new CourseProviderError(400, "Invalid course ID.");
    url.pathname += "courses/" + request.id;
  }
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET", headers: { Authorization: "Key " + key, Accept: "application/json" },
      signal: AbortSignal.timeout(12000), redirect: "error", cache: "no-store"
    });
  } catch {
    throw new CourseProviderError(502, "Course provider is unavailable. Try again later.");
  }
  if (response.status === 429) throw new CourseProviderError(429, "Course search limit reached. Try again later or check your API usage.");
  if (response.status === 401 || response.status === 403) throw new CourseProviderError(503, "Course provider access is not available. Contact your administrator.");
  if (response.status === 404) throw new CourseProviderError(404, "Course not found.");
  if (!response.ok) throw new CourseProviderError(502, "Course provider is unavailable. Try again later.");
  try {
    const raw: unknown = await response.json();
    return request.type === "search"
      ? { type: "search" as const, courses: normalizeSearch(raw) }
      : { type: "detail" as const, course: normalizeCourse(raw, request.id) };
  } catch {
    // Do not reflect raw response, request headers, or provider exceptions.
    throw new CourseProviderError(502, "The course provider returned incomplete or invalid data.");
  }
}
