import {NextResponse} from "next/server";
import {revalidatePath} from "next/cache";
import {getCurrentTeam,isTeamStaff,authStatusCode} from "../../../lib/auth/get-current-team";
import {isSameOriginRequest} from "../../../lib/auth/same-origin";
import {createAdminClient} from "../../../lib/supabase/admin";
import {teamFavoritesEnabled} from "../../../lib/course-library/favorites-server";
import {courseLibraryFixturesEnabled} from "../../../lib/course-library/server";
import {isProviderCourseId} from "../../../lib/course-library/model";
import {uuid} from "../../../lib/offseason/model";
import {object} from "../../../lib/course-library/persistence";
export const dynamic="force-dynamic";
const reply=(message:string,status:number,success=false)=>NextResponse.json({message,success},{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(request:Request){
  // Writes never use the relaxed development proxy-origin fallback.
  if(!isSameOriginRequest(request))return reply("Invalid request origin.",403);
  const current=await getCurrentTeam();
  if(!current.data)return reply("Sign in with a team account.",authStatusCode(current.status));
  const {team,user,role}=current.data;
  if(!teamFavoritesEnabled(team.id)||!isTeamStaff(role))return reply("Saved course management is not available to this account.",403);
  let body:unknown;
  try{body=await request.json();}catch{return reply("Invalid request.",400);}
  if(!object(body)||body.teamId!==team.id||!isProviderCourseId(body.providerCourseId)||typeof body.action!=="string"||!["save","link","remove"].includes(body.action))return reply("Invalid saved course request.",400);
  const provider=courseLibraryFixturesEnabled()?"fixture":"golfcourseapi";
  if(body.provider!==provider)return reply("Invalid course source.",400);
  const manualId=body.linkedCourseId??null;
  if(manualId!==null&&(!uuid(manualId)||body.action!=="link"))return reply("Choose a valid existing team course.",400);
  const {data,error}=await createAdminClient().rpc("team_library_change",{p_actor:user.id,p_team:team.id,p_provider:provider,p_course_id:body.providerCourseId,p_action:body.action,p_manual_id:manualId});
  if(error||data!==true)return reply(error?.code==="23505"?"That existing course is already linked to another library course.":error?.code==="42501"?"This course is not available to your team.":"Could not update saved library courses.",error?.code==="42501"?403:400);
  for(const path of ["/courses","/course-library","/events","/enter-score"])revalidatePath(path);
  return reply(body.action==="save"?"Saved to My Team's Courses.":body.action==="remove"?"Removed from the saved library list. Existing courses and scores are unchanged.":"Course link updated. Existing scorecards and scores are unchanged.",200,true);
}
