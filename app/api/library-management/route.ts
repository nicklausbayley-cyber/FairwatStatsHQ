import {NextResponse} from "next/server";
import {revalidatePath} from "next/cache";
import {getCurrentTeam,isTeamStaff,authStatusCode} from "../../../lib/auth/get-current-team";
import {isSameOriginRequest} from "../../../lib/auth/same-origin";
import {createAdminClient} from "../../../lib/supabase/admin";
import {libraryRecordWritesEnabled,object,resolveStoredFixtureCard,scorecardReference} from "../../../lib/course-library/persistence";
import {offseasonWritesEnabled} from "../../../lib/offseason/server";
import {normalizeDevelopmentRound,uuid,type DevelopmentRound} from "../../../lib/offseason/model";
import type {CourseScorecard} from "../../../lib/course-library/model";
import type {Json} from "../../../lib/supabase/types";

export const dynamic="force-dynamic";
const reply=(message:string,status:number,success=false)=>NextResponse.json({success,message},{status,headers:{"Cache-Control":"private, no-store"}});
const eventTypes=["practice","match","invitational","qualifier","tournament"];
export async function POST(request:Request){
 if(!isSameOriginRequest(request))return reply("Invalid request origin.",403);
 const current=await getCurrentTeam();
 if(!current.data)return reply("Sign in with a team account.",authStatusCode(current.status));
 const {supabase,team,user,role}=current.data;
 if(!libraryRecordWritesEnabled(team.id))return reply("Library management is not enabled for this team.",403);
 if(!isTeamStaff(role))return reply("Only coaches and admins can manage saved records.",403);
 let body:unknown;
 try{body=await request.json();}catch{return reply("Invalid request.",400);}
 if(!object(body)||body.teamId!==team.id||!uuid(body.id)||(body.action!=="update"&&body.action!=="delete"))return reply("Invalid selected record or action.",400);
 const {id,action}=body;
 const args={p_actor:user.id,p_team:team.id,p_id:id,p_action:action};
 const db=createAdminClient();
 let patch:Json=null;
 const rpcReply=(error:{code?:string}|null,data:boolean|null,success:string)=>{
   if(error||data!==true)return reply(error?.code==="42501"?"Record not available to this team.":error?.code==="P0002"?"Saved library record not found.":error?.code==="23514"?"This record is linked to submitted scores or its layout changed. Reload and keep the saved date and scorecard.":"Unable to update this record. Check the submitted values.",error?.code==="42501"?403:error?.code==="P0002"?404:error?.code==="23514"?409:400);
   for(const path of ["/events","/enter-score","/dashboard","/statistics","/coach-insights","/players","/off-season","/roster"])revalidatePath(path);
   revalidatePath("/players/[id]","page");revalidatePath("/rounds/[id]","page");revalidatePath("/events/[id]/report","page");
   return reply(success,200,true);
 };
 try{
   if(body.kind==="event"){
     let card:CourseScorecard|null=null;
     if(action==="update"){
       const p=body.patch;
       if(!object(p)||typeof p.name!=="string"||!p.name.trim()||p.name.length>200||typeof p.eventType!=="string"||!eventTypes.includes(p.eventType)||typeof p.eventDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(p.eventDate))return reply("Enter valid event details.",400);
       patch={name:p.name.trim(),eventType:p.eventType,eventDate:p.eventDate};
       if(body.library!=null)card=await resolveStoredFixtureCard(body.library,team.id);
     }
     const {data,error}=await db.rpc("library_manage_event",{...args,p_patch:patch,p_card:card as unknown as Json});
     return rpcReply(error,data,action==="delete"?"Library event deleted.":"Library event updated.");
   }
   if(body.kind==="round"){
     if(action==="update"){
       const {data:round,error}=await supabase.from("rounds").select("player_id,played_on,holes,library_scorecard").eq("team_id",team.id).eq("id",id).maybeSingle();
       if(error||!round?.library_scorecard)return reply("Saved library round not found.",404);
       if(!object(body.patch)||!Array.isArray(body.patch.holeEntries))return reply("Enter all saved hole scores.",400);
       const card=await resolveStoredFixtureCard(scorecardReference(round.library_scorecard as unknown as CourseScorecard),team.id);
       const normalized=normalizeDevelopmentRound({classification:"off_season",playerId:round.player_id,playedOn:round.played_on,holes:round.holes,notes:body.patch.notes,holeEntries:body.patch.holeEntries},{name:card.courseName,teamCourseId:null,scorecard:card,holes:card.holes});
       patch={...normalized,classification:"in_season"} as unknown as Json;
     }
     const {data,error}=await db.rpc("library_manage_round",{...args,p_payload:patch});
     return rpcReply(error,data,action==="delete"?"Library round deleted.":"Library round corrected. Original scorecard retained.");
   }
   if(body.kind==="offseason"&&offseasonWritesEnabled(team.id)){
     if(action==="update"){
       const {data:round,error}=await supabase.from("offseason_rounds").select("payload").eq("team_id",team.id).eq("id",id).maybeSingle();
       const existing=round?.payload as unknown as DevelopmentRound|undefined;
       if(error||!existing?.course.scorecard)return reply("Saved library development round not found.",404);
       if(!object(body.patch)||!Array.isArray(body.patch.holeEntries))return reply("Enter all saved hole scores.",400);
       // Preserve the exact original course snapshot; no provider call or manual course read.
       await resolveStoredFixtureCard(scorecardReference(existing.course.scorecard),team.id);
       patch=normalizeDevelopmentRound({...existing,notes:body.patch.notes,holeEntries:body.patch.holeEntries},existing.course) as unknown as Json;
     }
     const {data,error}=await db.rpc("library_manage_offseason",{...args,p_payload:patch});
     return rpcReply(error,data,action==="delete"?"Off-season round deleted. Official scores unchanged.":"Off-season round corrected. Official scores unchanged.");
   }
   return reply("Invalid library record type.",400);
 }catch(error){return reply(error instanceof Error?error.message:"Invalid record details.",400);}
}
