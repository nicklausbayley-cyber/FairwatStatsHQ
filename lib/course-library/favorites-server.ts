import "server-only";
import {createAdminClient} from "../supabase/admin";
import type {CurrentTeamContext} from "../auth/get-current-team";
import {courseLibraryProductionEnabled,courseLibraryStorageEnabled,courseLibraryFixturesEnabled} from "./server";
import {libraryLocalWritesEnabled} from "./persistence";
import type {TeamLibraryCourse} from "./favorites";

export function teamFavoritesEnabled(teamId:string){
  return process.env.FSHQ_LIBRARY_FAVORITES==="1"&&courseLibraryStorageEnabled(teamId)&&
    (courseLibraryProductionEnabled(teamId)||libraryLocalWritesEnabled());
}
export async function getTeamFavorites(current:CurrentTeamContext):Promise<{rows:TeamLibraryCourse[];error:string|null}>{
  if(!teamFavoritesEnabled(current.team.id))return {rows:[],error:null};
  try{
    const {data,error}=await createAdminClient().rpc("team_library_list",{p_actor:current.user.id,p_team:current.team.id,p_provider:courseLibraryFixturesEnabled()?"fixture":"golfcourseapi"});
    if(error||!Array.isArray(data))throw Error("Unavailable");
    return {rows:data as unknown as TeamLibraryCourse[],error:null};
  }catch{return {rows:[],error:"Saved library courses are temporarily unavailable. Your existing courses are unchanged."};}
}
