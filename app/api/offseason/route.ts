import { NextResponse } from "next/server";
import { getCurrentTeam, isTeamStaff, authStatusCode } from "../../../lib/auth/get-current-team";
import { isSameOriginRequest } from "../../../lib/auth/same-origin";
import { createAdminClient } from "../../../lib/supabase/admin";
import type { Json } from "../../../lib/supabase/types";
import { offseasonLocalStorageEnabled } from "../../../lib/offseason/server";
import { normalizeDevelopmentRound, uuid, type DevelopmentCourse } from "../../../lib/offseason/model";
import { courseLibraryFixturesEnabled, courseLibraryStorageEnabled } from "../../../lib/course-library/server";
import { createCourseLibraryStore } from "../../../lib/course-library/storage-server";
import { isProviderCourseId, selectScorecard, type HoleSelection } from "../../../lib/course-library/model";

export const dynamic="force-dynamic";
const reply=(message:string,status:number,success=false)=>NextResponse.json({success,message},{status,headers:{"Cache-Control":"private, no-store"}});
const obj=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==="object"&&!Array.isArray(v));

export async function POST(request:Request){
  if(!offseasonLocalStorageEnabled())return reply("Off-season persistence is available only on a disposable local database.",403);
  if(!isSameOriginRequest(request))return reply("Invalid request origin.",403);
  const current=await getCurrentTeam();
  if(!current.data)return reply("Sign in with a team account.",authStatusCode(current.status));
  const {supabase,team,user,role,profile}=current.data;
  let body:unknown;
  try{body=await request.json();}catch{return reply("Invalid score submission.",400);}
  if(!obj(body)||!obj(body.round))return reply("Invalid score submission.",400);
  const raw=body.round;
  const playerId=raw.playerId;
  if(!uuid(playerId))return reply("Invalid score submission.",400);
  if(raw.teamId!==team.id)return reply("The selected team has changed.",409);
  const {data:player,error:playerError}=await supabase.from("players").select("id,profile_id,status").eq("team_id",team.id).eq("id",playerId).maybeSingle();
  if(playerError||!player||player.status!=="active"||(!isTeamStaff(role)&&player.profile_id!==profile.id))return reply("Player not available for this team/account.",403);
  let course:DevelopmentCourse={name:null,teamCourseId:null,scorecard:null,holes:[]};
  try{
    if(body.library!=null){
      const lib=body.library;
      if(!obj(lib)||!courseLibraryFixturesEnabled()||!courseLibraryStorageEnabled()||!isProviderCourseId(lib.providerCourseId)||!uuid(lib.versionId)||typeof lib.teeKey!=="string"||!["front_9","back_9","full_18"].includes(String(lib.selection))||raw.courseId) return reply("A verified stored fictional course version is required.",400);
      const detail=await createCourseLibraryStore().detail("fixture",lib.providerCourseId);
      if(!detail||detail.versionId!==lib.versionId)return reply("Course reference changed. Select the scorecard again.",409);
      const card=selectScorecard(detail,lib.teeKey,lib.selection as HoleSelection);
      if(!card)return reply("Invalid rated tee or hole selection.",400);
      course={name:card.courseName,teamCourseId:null,scorecard:card,holes:card.holes};
    }else if(raw.courseId!=null&&raw.courseId!==""){
      if(!uuid(raw.courseId))return reply("Invalid team course.",400);
      const {data:saved,error}=await supabase.from("courses").select("id,name").eq("team_id",team.id).eq("id",raw.courseId).maybeSingle();
      if(error||!saved)return reply("Course not available for this team.",403);
      const {data:layout,error:layoutError}=await supabase.from("course_holes").select("hole_number,par,handicap,yardage").eq("course_id",saved.id).order("hole_number");
      if(layoutError)return reply("Could not verify course layout.",500);
      course={name:saved.name,teamCourseId:saved.id,scorecard:null,holes:(layout??[]).map(h=>({holeNumber:h.hole_number,par:h.par,handicap:h.handicap,yardage:h.yardage}))};
    }
    const round=normalizeDevelopmentRound(raw,course);
    const {data,error}=await createAdminClient().rpc("offseason_save",{p_actor:user.id,p_team:team.id,p_player:player.id,p_payload:round as unknown as Json});
    if(error||!data)return reply("Could not save the off-season round. No official round was created.",error?.code==="42501"?403:500);
    return reply("Off-season round saved in the local test database. Official statistics are unchanged.",201,true);
  }catch(error){return reply(error instanceof Error?error.message:"Invalid off-season round.",400);}
}
