import "server-only";
import {createAdminClient} from "../supabase/admin";
import {teamFavoritesEnabled} from "../course-library/favorites-server";
import {courseLibraryFixturesEnabled,courseLibraryProductionEnabled} from "../course-library/server";
import {libraryLocalWritesEnabled,object} from "../course-library/persistence";
import type {ManualCourseChoice,TeamLibraryCourse} from "../course-library/favorites";

export function supportLibraryEnabled(teamId:string){
 return teamFavoritesEnabled(teamId)&&(courseLibraryProductionEnabled(teamId)||libraryLocalWritesEnabled());
}
export function supportLibraryProvider(){return courseLibraryFixturesEnabled()?"fixture":"golfcourseapi";}
export type SupportLibraryInventory={teamName:string;rows:TeamLibraryCourse[];manualCourses:ManualCourseChoice[]};
export async function getSupportLibraryInventory(actorId:string,teamId:string):Promise<{inventory:SupportLibraryInventory|null;status:number}>{
 if(!supportLibraryEnabled(teamId))return {inventory:null,status:403};
 try{
  const {data,error}=await createAdminClient().rpc("support_library_list",{p_actor:actorId,p_team:teamId,p_provider:supportLibraryProvider()});
  if(error)return {inventory:null,status:error.code==="42501"?403:503};
  if(data===null)return {inventory:null,status:404};
  if(!object(data)||typeof data.teamName!=="string"||!Array.isArray(data.rows)||!Array.isArray(data.manualCourses))return {inventory:null,status:503};
  return {inventory:data as unknown as SupportLibraryInventory,status:200};
 }catch{return {inventory:null,status:503};}
}
