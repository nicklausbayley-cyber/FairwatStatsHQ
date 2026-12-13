import "server-only";

import { CourseProviderError, fetchCourseProvider, type ProviderRequest } from "./provider";
import { fixtureLookup } from "./fixtures";
import { configuredCallCap, lookupWithStorage } from "./storage";
import { createCourseLibraryStore } from "./storage-server";
import { fixtureMode,libraryEnabled,storageEnabled,productionLibraryEnabled } from "./config";

// Production discovery is an explicitly enabled, team-allowlisted pilot.
export function courseLibraryFixturesEnabled(){return fixtureMode(process.env);}
export function courseLibraryEnabled(teamId?:string){return libraryEnabled(process.env,teamId);}
export function courseLibraryProductionEnabled(teamId?:string){return productionLibraryEnabled(process.env,teamId);}
const guard = globalThis as typeof globalThis & {
  fshqCourseLibraryBudget?: { day: string; count: number; lastRequest: number };
};

export function courseLibraryStorageEnabled(teamId?:string){return storageEnabled(process.env,teamId);}

export async function queryCourseLibrary(request: ProviderRequest, forceProvider = false, teamId?:string) {
  if (!courseLibraryEnabled(teamId)) throw new CourseProviderError(503, "Course library is not enabled for this team.");
  if(process.env.GOLFCOURSE_LIBRARY_STORAGE==="1"&&!courseLibraryStorageEnabled(teamId)) {
    throw new CourseProviderError(503,"Shared storage is not enabled for this environment. Use the development preview or authorized pilot.");
  }
  if(courseLibraryStorageEnabled(teamId)) {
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
