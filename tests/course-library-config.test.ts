import test from "node:test";
import assert from "node:assert/strict";
import {fixtureMode,libraryEnabled,productionLibraryEnabled,storageEnabled,productionSchemaReady,productionRecordsEnabled,productionOffseasonEnabled,type LibraryEnvironment} from "../lib/course-library/config";
const teamA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",teamB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const prod:LibraryEnvironment={FSHQ_LIBRARY_SCHEMA_READY:"1",NODE_ENV:"production",VERCEL_ENV:"production",GOLFCOURSE_LIBRARY_ENABLED:"1",GOLFCOURSE_LIBRARY_PRODUCTION:"1",GOLFCOURSE_LIBRARY_STORAGE:"1",GOLFCOURSE_LIBRARY_REUSE_APPROVED:"1",GOLFCOURSE_LIBRARY_PILOT_TEAMS:teamA,GOLFCOURSE_API_KEY:"test-key",SUPABASE_SERVICE_ROLE_KEY:"test-service",NEXT_PUBLIC_SUPABASE_URL:"https://example.invalid"};
test("production discovery requires every explicit flag, server-only credentials and a selected allowlisted team",()=>{
  assert.equal(productionLibraryEnabled(prod,teamA),true);
  assert.equal(storageEnabled(prod,teamA),true);
  assert.equal(libraryEnabled(prod,teamB),false);
  assert.equal(libraryEnabled(prod),false);
  for(const key of ["FSHQ_LIBRARY_SCHEMA_READY","GOLFCOURSE_LIBRARY_ENABLED","GOLFCOURSE_LIBRARY_PRODUCTION","GOLFCOURSE_LIBRARY_STORAGE","GOLFCOURSE_LIBRARY_REUSE_APPROVED","GOLFCOURSE_API_KEY","SUPABASE_SERVICE_ROLE_KEY"] as const)assert.equal(libraryEnabled({...prod,[key]:undefined},teamA),false,key);
  assert.equal(libraryEnabled({...prod,GOLFCOURSE_LIBRARY_PILOT_TEAMS:"*"},teamA),false);
  assert.equal(libraryEnabled({...prod,GOLFCOURSE_LIBRARY_PILOT_TEAMS:teamA+",oops"},teamA),false);
  assert.equal(libraryEnabled({...prod,GOLFCOURSE_LIBRARY_FIXTURES:"1"},teamA),false);
  assert.equal(libraryEnabled({...prod,VERCEL_ENV:"preview"},teamA),false);
});
test("multiple pilot schools are explicit and fixture storage is strictly disposable",()=>{
  assert.equal(productionLibraryEnabled({...prod,GOLFCOURSE_LIBRARY_PILOT_TEAMS:teamA+", "+teamB},teamB),true);
  const dev:LibraryEnvironment={...prod,NODE_ENV:"development",VERCEL_ENV:undefined,GOLFCOURSE_LIBRARY_FIXTURES:"1"};
  assert.equal(fixtureMode(dev),true);
  assert.equal(libraryEnabled(dev),true);
  assert.equal(storageEnabled(dev),false);
  assert.equal(storageEnabled({...dev,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321"}),true);
  assert.equal(storageEnabled({...dev,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1.example.invalid"}),false);
  assert.equal(storageEnabled({...dev,GOLFCOURSE_LIBRARY_FIXTURES:"0"}),false);
  assert.equal(libraryEnabled({...dev,VERCEL_ENV:"preview"}),false);
});

test("release gates separate discovery and record writes, with independent schema reads",()=>{
 const records={...prod,FSHQ_LIBRARY_RECORDS:"1",FSHQ_LIBRARY_FAVORITES:"1"};
 assert.equal(productionRecordsEnabled(prod,teamA),false);
 assert.equal(productionRecordsEnabled(records,teamA),true);
 assert.equal(productionRecordsEnabled(records,teamB),false);
 assert.equal(productionRecordsEnabled({...records,FSHQ_LIBRARY_FAVORITES:"0"},teamA),false);
 assert.equal(productionOffseasonEnabled(records,teamA),false);
 assert.equal(productionOffseasonEnabled({...records,FSHQ_OFFSEASON_PRODUCTION:"1"},teamA),true);
 const paused={...records,GOLFCOURSE_LIBRARY_ENABLED:"0"};
 assert.equal(productionSchemaReady(paused),true);
 assert.equal(productionRecordsEnabled(paused,teamA),false);
 assert.equal(productionRecordsEnabled({...records,VERCEL_ENV:"preview"},teamA),false);
});
