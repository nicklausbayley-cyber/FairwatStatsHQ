// Pure environment parsing, shared by server code and offline regression tests.
// No provider keys, team data or hosted environment values are included in responses.
export type LibraryEnvironment = {
  NODE_ENV?:string; VERCEL_ENV?:string;
  GOLFCOURSE_LIBRARY_ENABLED?:string; GOLFCOURSE_LIBRARY_FIXTURES?:string;
  GOLFCOURSE_LIBRARY_STORAGE?:string; GOLFCOURSE_LIBRARY_REUSE_APPROVED?:string;
  GOLFCOURSE_LIBRARY_PRODUCTION?:string; GOLFCOURSE_LIBRARY_PILOT_TEAMS?:string;
  GOLFCOURSE_API_KEY?:string; SUPABASE_SERVICE_ROLE_KEY?:string;
  NEXT_PUBLIC_SUPABASE_URL?:string;
  FSHQ_LIBRARY_SCHEMA_READY?:string; FSHQ_LIBRARY_RECORDS?:string; FSHQ_LIBRARY_FAVORITES?:string; FSHQ_OFFSEASON_PRODUCTION?:string;
};
const has=(v:string|undefined)=>Boolean(v?.trim());
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function fixtureMode(env:LibraryEnvironment){
  return env.NODE_ENV==="development" && env.VERCEL_ENV!=="production" && env.VERCEL_ENV!=="preview" && env.GOLFCOURSE_LIBRARY_FIXTURES==="1";
}
export function disposableDatabase(env:LibraryEnvironment){
  try{
    const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL??"");
    return url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname);
  }catch{return false;}
}
export function productionSchemaReady(env:LibraryEnvironment){
  return env.NODE_ENV==="production"&&env.VERCEL_ENV==="production"&&env.FSHQ_LIBRARY_SCHEMA_READY==="1"&&env.GOLFCOURSE_LIBRARY_FIXTURES!=="1";
}
export function productionLibraryEnabled(env:LibraryEnvironment,teamId?:string){
  if(!productionSchemaReady(env)||env.GOLFCOURSE_LIBRARY_ENABLED!=="1"||
    env.GOLFCOURSE_LIBRARY_PRODUCTION!=="1"||env.GOLFCOURSE_LIBRARY_STORAGE!=="1"||
    env.GOLFCOURSE_LIBRARY_REUSE_APPROVED!=="1"||env.GOLFCOURSE_LIBRARY_FIXTURES==="1"||
    !has(env.GOLFCOURSE_API_KEY)||!has(env.SUPABASE_SERVICE_ROLE_KEY)||!teamId||!uuid.test(teamId))return false;
  const ids=(env.GOLFCOURSE_LIBRARY_PILOT_TEAMS??"").split(",").map(id=>id.trim().toLowerCase()).filter(Boolean);
  // No wildcards, invalid or empty IDs, and no accidental enablement for all teams.
  return ids.length>0&&ids.every(id=>uuid.test(id))&&ids.includes(teamId.toLowerCase());
}
export function libraryEnabled(env:LibraryEnvironment,teamId?:string){
  if(productionLibraryEnabled(env,teamId))return true;
  return env.NODE_ENV==="development" && env.VERCEL_ENV!=="production" && env.VERCEL_ENV!=="preview" &&
    env.GOLFCOURSE_LIBRARY_ENABLED==="1"&&(fixtureMode(env)||has(env.GOLFCOURSE_API_KEY));
}
export function storageEnabled(env:LibraryEnvironment,teamId?:string){
  if(productionLibraryEnabled(env,teamId))return true;
  if(!libraryEnabled(env,teamId)||env.GOLFCOURSE_LIBRARY_STORAGE!=="1"||!has(env.SUPABASE_SERVICE_ROLE_KEY))return false;
  // Dev must never persist test fixtures or real provider data to a hosted DB.
  // Hosted shared storage is only permitted from the explicit production pilot.
  if(!disposableDatabase(env))return false;
  return fixtureMode(env)||env.GOLFCOURSE_LIBRARY_REUSE_APPROVED==="1";
}

export function productionRecordsEnabled(env:LibraryEnvironment,teamId?:string){
  return productionLibraryEnabled(env,teamId)&&env.FSHQ_LIBRARY_RECORDS==="1"&&env.FSHQ_LIBRARY_FAVORITES==="1";
}
export function productionOffseasonEnabled(env:LibraryEnvironment,teamId?:string){
  return productionRecordsEnabled(env,teamId)&&env.FSHQ_OFFSEASON_PRODUCTION==="1";
}
