import { NextResponse } from "next/server";
import { getCurrentTeam, authStatusCode } from "../../../lib/auth/get-current-team";
import { isCourseLibraryOrigin, courseLibraryOriginDiagnostic } from "../../../lib/course-library/origin";
import { cleanSearch, isProviderCourseId } from "../../../lib/course-library/model";
import { CourseProviderError, type ProviderRequest } from "../../../lib/course-library/provider";
import { courseLibraryEnabled, queryCourseLibrary } from "../../../lib/course-library/server";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isCourseLibraryOrigin(request, process.env)) {
    if (process.env.NODE_ENV === "development" && process.env.GOLFCOURSE_LIBRARY_ENABLED === "1") {
      // Only selected origin metadata; never cookies, tokens, bodies or API keys.
      console.warn("[course-library] Origin rejected", courseLibraryOriginDiagnostic(request, process.env));
    }
    return respond({ message: "Invalid request origin (course library preview). Check the development terminal." }, 403);
  }
  const current = await getCurrentTeam();
  if (!current.data) return respond({ message: "Sign in with an authorized team account." }, authStatusCode(current.status));
  if (!courseLibraryEnabled(current.data.team.id)) return respond({ message: "Course library is not enabled for this team." }, 503);
  let input: unknown;
  try { input = await request.json(); } catch { return respond({ message: "Invalid request." }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return respond({ message: "Invalid request." }, 400);
  const body = input as Record<string, unknown>;
  let lookup: ProviderRequest;
  if (body.type === "search") {
    const query = cleanSearch(body.query);
    if (!query) return respond({ message: "Enter a course name of 3–80 characters." }, 400);
    lookup = { type: "search", query };
  } else if (body.type === "detail" && isProviderCourseId(body.id)) {
    lookup = { type: "detail", id: body.id };
  } else return respond({ message: "Invalid course lookup." }, 400);
  try {
    return respond(await queryCourseLibrary(lookup, lookup.type === "search" && body.forceProvider === true, current.data.team.id));
  } catch (error) {
    if (error instanceof CourseProviderError) return respond({ message: error.message }, error.status);
    return respond({ message: "Unable to load course data." }, 500);
  }
}
