import "server-only";
import {courseLibraryEnabled,courseLibraryFixturesEnabled,courseLibraryStorageEnabled} from "./server";
import {createAdminClient} from "../supabase/admin";
import {selectScorecard,isProviderCourseId,type CourseDetail,type HoleSelection,type CourseScorecard} from "./model";
import {productionSchemaReady,productionRecordsEnabled} from "./config";
import {uuid} from "../offseason/model";
export function libraryLocalWritesEnabled(){
  return courseLibraryEnabled()&&courseLibraryFixturesEnabled()&&courseLibraryStorageEnabled()&&
    process.env.VERCEL_ENV!=="production"&&process.env.FSHQ_LIBRARY_LOCAL_WRITES==="1"&&Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}
export function libraryProductionWritesEnabled(teamId:string){return productionRecordsEnabled(process.env,teamId);}
export function libraryRecordWritesEnabled(teamId:string){return libraryLocalWritesEnabled()||libraryProductionWritesEnabled(teamId);}
export function librarySchemaReady(){return libraryLocalWritesEnabled()||productionSchemaReady(process.env);}
export const object=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==="object"&&!Array.isArray(v));
export function scorecardReference(card:CourseScorecard){
  return {providerCourseId:card.providerCourseId,versionId:card.versionId,teeKey:card.teeKey,selection:card.selection};
}
export async function resolveStoredFixtureCard(input:unknown,teamId?:string):Promise<CourseScorecard>{
  const provider=teamId&&libraryProductionWritesEnabled(teamId)?"golfcourseapi":courseLibraryFixturesEnabled()&&courseLibraryStorageEnabled()?"fixture":null;
  if(!provider)throw Error("Saved scorecards are not enabled for this environment.");
  if(!object(input))throw Error("Choose a saved course reference.");
  const {versionId,providerCourseId,teeKey,selection}=input;
  if(!uuid(versionId)||!isProviderCourseId(providerCourseId)||typeof teeKey!=="string"||!["front_9","back_9","full_18"].includes(String(selection)))throw Error("Choose a stored course, rated tee and hole selection.");
  const {data,error}=await createAdminClient().rpc("course_library_version",{p_version:versionId});
  if(error||!data)throw Error("The stored course version is unavailable.");
  const detail=data as unknown as CourseDetail;
  if(detail.provider!==provider||detail.providerCourseId!==providerCourseId||detail.versionId!==versionId)throw Error("The selected reference is not available in this course source.");
  const card=selectScorecard(detail,teeKey,selection as HoleSelection);
  if(!card)throw Error("The rated scorecard is unavailable.");
  return card;
}
