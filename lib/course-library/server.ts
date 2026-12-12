import "server-only";

import { CourseProviderError, fetchCourseProvider, type ProviderRequest } from "./provider";

// Stage 1 is deliberately unavailable in deployed builds until license,
// durable storage, distributed quota controls and production rollout are approved.
export function courseLibraryEnabled() {
  return process.env.NODE_ENV === "development" &&
    process.env.GOLFCOURSE_LIBRARY_ENABLED === "1" &&
    Boolean(process.env.GOLFCOURSE_API_KEY?.trim());
}

const guard = globalThis as typeof globalThis & {
  fshqCourseLibraryBudget?: { day: string; count: number; lastRequest: number };
};

export async function queryCourseLibrary(request: ProviderRequest) {
  if (!courseLibraryEnabled()) throw new CourseProviderError(503, "Course library preview is disabled.");
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  if (!guard.fshqCourseLibraryBudget || guard.fshqCourseLibraryBudget.day !== day) {
    guard.fshqCourseLibraryBudget = { day, count: 0, lastRequest: 0 };
  }
  const budget = guard.fshqCourseLibraryBudget;
  // Best effort in this single development process only. Provider enforces actual quota.
  if (budget.count >= 25) throw new CourseProviderError(429, "Local daily testing budget reached. Check provider usage before resuming.");
  if (now - budget.lastRequest < 1000) throw new CourseProviderError(429, "Please wait a moment before another lookup.");
  budget.count++;
  budget.lastRequest = now;
  return fetchCourseProvider(request, process.env.GOLFCOURSE_API_KEY!);
}
