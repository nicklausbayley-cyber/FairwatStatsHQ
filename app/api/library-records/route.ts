import {NextResponse} from "next/server";
import {getCurrentTeam,isTeamStaff,authStatusCode} from "../../../lib/auth/get-current-team";
import {isSameOriginRequest} from "../../../lib/auth/same-origin";
import {createAdminClient} from "../../../lib/supabase/admin";
import type {Database,Json} from "../../../lib/supabase/types";
import {libraryRecordWritesEnabled,libraryProductionWritesEnabled,object,resolveStoredFixtureCard,scorecardReference} from "../../../lib/course-library/persistence";
import type {CourseScorecard} from "../../../lib/course-library/model";
import {normalizeDevelopmentRound,uuid} from "../../../lib/offseason/model";
import {revalidatePath} from "next/cache";

export const dynamic="force-dynamic";
const reply=(message:string,status:number,success=false)=>NextResponse.json({message,success},{status,headers:{"Cache-Control":"private, no-store"}});
const types=["practice","match","invitational","qualifier","tournament"];
export async function POST(request:Request){
  if(!isSameOriginRequest(request))return reply("Invalid request origin.",403);
  const current=await getCurrentTeam();
  if(!current.data)return reply("Sign in with a team account.",authStatusCode(current.status));
  const {supabase,team,user,role,profile}=current.data;
  if(!libraryRecordWritesEnabled(team.id))return reply("Library record writes are not enabled for this team.",403);
  const production=libraryProductionWritesEnabled(team.id);
  let body:unknown;
  try{body=await request.json();}catch{return reply("Invalid request.",400);}
  if(!object(body)||body.teamId!==team.id)return reply("Selected team changed. Reload the form.",409);
  const db=createAdminClient();
  try{
    if(body.action==="event"){
      if(!isTeamStaff(role))return reply("Only coaches and admins can create events.",403);
      if(typeof body.name!=="string"||!body.name.trim()||body.name.length>200||typeof body.eventType!=="string"||!types.includes(body.eventType)||typeof body.eventDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.eventDate))return reply("Enter valid event details.",400);
      const card=await resolveStoredFixtureCard(body.library,team.id);
      const {data,error}=await db.rpc("library_create_event",{p_actor:user.id,p_team:team.id,p_name:body.name.trim(),p_type:body.eventType as Database["public"]["Enums"]["event_type"],p_date:body.eventDate,p_card:card as unknown as Json});
      if(error||!data)return reply("Unable to save event. Confirm team access, active season and scorecard.",error?.code==="42501"?403:400);
      for(const path of ["/events","/dashboard","/enter-score"])revalidatePath(path);
      return reply(production?"Library event added to the schedule.":"Library event saved in the local test database.",201,true);
    }
    if(body.action!=="round"||!object(body.round))return reply("Invalid record action.",400);
    const raw=body.round,playerId=raw.playerId;
    if(raw.classification!=="in_season"||raw.teamId!==team.id||raw.courseId||!uuid(playerId))return reply("Choose a valid in-season player and library course.",400);
    const eventId=raw.eventId==null||raw.eventId===""?null:raw.eventId;
    if(eventId!==null&&!uuid(eventId))return reply("Invalid event.",400);
    const {data:player,error:playerError}=await supabase.from("players").select("id,profile_id,status").eq("team_id",team.id).eq("id",playerId).maybeSingle();
    if(playerError||!player||player.status!=="active"||(!isTeamStaff(role)&&player.profile_id!==profile.id))return reply("Player not available to this team/account.",403);
    let card:CourseScorecard;
    if(eventId){
      const {data:event,error}=await supabase.from("events").select("event_date,library_scorecard,library_version_id").eq("id",eventId).eq("team_id",team.id).maybeSingle();
      if(error||!event?.library_scorecard||!event.library_version_id)return reply("The selected library event is unavailable.",404);
      if(raw.playedOn!==event.event_date)return reply("Use the saved event date.",400);
      card=await resolveStoredFixtureCard(scorecardReference(event.library_scorecard as unknown as CourseScorecard),team.id);
    }else card=await resolveStoredFixtureCard(body.library,team.id);
    // Share the strict hole normalization, but explicitly write to the official
    // in-season RPC only after event/season authorization.
    const normalized=normalizeDevelopmentRound({...raw,classification:"off_season",eventId:null,seasonId:null,countsTowardLineup:false},{name:card.courseName,teamCourseId:null,scorecard:card,holes:card.holes});
    const payload={...normalized,classification:"in_season"};
    const {data,error}=await db.rpc("library_save_round",{p_actor:user.id,p_team:team.id,p_player:playerId,p_event:eventId,p_card:card as unknown as Json,p_payload:payload as unknown as Json});
    if(error||!data)return reply("Unable to save in-season round. Confirm an assigned season and matching scorecard.",error?.code==="42501"?403:400);
    for(const path of ["/dashboard","/statistics","/coach-insights","/players","/enter-score","/events"])revalidatePath(path);
    return reply(production?"Round submitted successfully.":"Library round saved in the local test database.",201,true);
  }catch(error){return reply(error instanceof Error?error.message:"Unable to validate library record.",400);}
}
