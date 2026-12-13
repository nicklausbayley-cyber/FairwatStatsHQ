import "server-only";

import { CourseProviderError, fetchCourseProvider, type ProviderRequest } from "./provider";
import { fixtureLookup } from "./fixtures";
import { configuredCallCap, lookupWithStorage } from "./storage";
import { createCourseLibraryStore } from "./storage-server";

// Stage 1 is deliberately unavailable in deployed builds until license,
// durable storage, distributed quota controls and production rollout are approved.
export function courseLibraryFixturesEnabled() {
  return process.env.NODE_ENV === "development" && process.env.GOLFCOURSE_LIBRARY_FIXTURES === "1";
}

export function courseLibraryEnabled() {
  return process.env.NODE_ENV === "development" &&
    process.env.GOLFCOURSE_LIBRARY_ENABLED === "1" &&
    (courseLibraryFixturesEnabled() || Boolean(process.env.GOLFCOURSE_API_KEY?.trim()));
}

const guard = globalThis as typeof globalThis & {
  fshqCourseLibraryBudget?: { day: string; count: number; lastRequest: number };
};

// Durable storage is deliberately opt-in, and this branch remains dev-only.
export function courseLibraryStorageEnabled() {
  if(!courseLibraryEnabled()||process.env.GOLFCOURSE_LIBRARY_STORAGE!=="1")return false;
  if(courseLibraryFixturesEnabled()){
    // Synthetic reference records must never be written to hosted Supabase.
    try {
      const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
      return url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname);
    } catch { return false; }
  }
  return process.env.GOLFCOURSE_LIBRARY_REUSE_APPROVED==="1" &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function queryCourseLibrary(request: ProviderRequest, forceProvider = false) {
  if (!courseLibraryEnabled()) throw new CourseProviderError(503, "Course library preview is disabled.");
  if(process.env.GOLFCOURSE_LIBRARY_STORAGE==="1"&&!courseLibraryStorageEnabled()) {
    throw new CourseProviderError(503,"Shared storage is not authorized in this environment. Use the read-only preview or a disposable local database.");
  }
  if(courseLibraryStorageEnabled()) {
    const fixture=courseLibraryFixturesEnabled();
    return lookupWithStorage(request,{
      store:createCourseLibraryStore(),provider:fixture?"fixture":"golfcourseapi",
      fetchSource:fixture?async r=>fixtureLookup(r):r=>fetchCourseProvider(r,process.env.GOLFCOURSE_API_KEY!),
      cap:configuredCallCap(process.env.GOLFCOURSE_LIBRARY_PLAN,process.env.GOLFCOURSE_LIBRARY_MAX_CALLS),forceProvider
    });
  }
  // Offline fixture mode takes precedence over the real provider even when a key is present.
  if (courseLibraryFixturesEnabled()) return fixtureLookup(request);
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  if (!guard.fshqCourseLibraryBudget || guard.fshqCourseLibraryBudget.day !== day) {
    guard.fshqCourseLibraryBudget = { day, count: 0, lastRequest: 0 };
  }
  const budget = guard.fshqCourseLibraryBudget;
  // Best effort in this single development process only. Provider enforces actual quota.
  const requestedCap = Number(process.env.GOLFCOURSE_LIBRARY_MAX_CALLS ?? "8");
  const cap = Number.isInteger(requestedCap) && requestedCap >= 0 && requestedCap <= 18 ? requestedCap : 8;
  if (budget.count >= cap) throw new CourseProviderError(429, "Local daily testing budget reached. Check provider usage before resuming.");
  if (now - budget.lastRequest < 1000) throw new CourseProviderError(429, "Please wait a moment before another lookup.");
  budget.count++;
  budget.lastRequest = now;
  return fetchCourseProvider(request, process.env.GOLFCOURSE_API_KEY!);
}
