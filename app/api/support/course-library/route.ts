import "server-only";
import {NextResponse} from "next/server";
import {revalidatePath} from "next/cache";
import {getSupportAdminStatus,supportAdminStatusCode} from "../../../../lib/auth/support-admin";
import {isSameOriginRequest} from "../../../../lib/auth/same-origin";
import {isUuid} from "../../../../lib/support/course-input";
import {getSupportLibraryInventory,supportLibraryEnabled,supportLibraryProvider} from "../../../../lib/support/course-library";
import {object} from "../../../../lib/course-library/persistence";
import {allowedSelections,cleanSearch,isProviderCourseId,type CourseDetail} from "../../../../lib/course-library/model";
import {CourseProviderError,type ProviderRequest} from "../../../../lib/course-library/provider";
import {queryCourseLibrary} from "../../../../lib/course-library/server";
import {createAdminClient} from "../../../../lib/supabase/admin";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const fail=(message:string,status=400)=>reply({success:false,message},status);
export async function POST(request:Request){
 if(!isSameOriginRequest(request))return fail("Invalid request origin.",403);
 const access=await getSupportAdminStatus();
 if(!access.data)return fail(access.error,supportAdminStatusCode(access.status));
 let body:unknown;
 try{body=await request.json();}catch{return fail("Invalid request.");}
 if(!object(body)||!isUuid(body.teamId))return fail("Select a valid team.");
 const teamId=body.teamId;
 if(!supportLibraryEnabled(teamId))return fail("Course library is not enabled for this team.",403);
 // Require both the server support allowlist and the existing database support
 // actor grant before any shared lookup or quota reservation. No impersonation.
 const context=await getSupportLibraryInventory(access.data.user.id,teamId);
 if(!context.inventory)return fail(context.status===403?"Support access is not authorized.":context.status===404?"Team not found.":"Support course library is temporarily unavailable.",context.status);
 try{
  if(body.type==="search"||body.type==="detail"){
   let lookup:ProviderRequest;
   if(body.type==="search"){
    const query=cleanSearch(body.query);
    if(!query)return fail("Enter a course name of 3–80 characters.");
    lookup={type:"search",query};
   }else{
    if(!isProviderCourseId(body.id))return fail("Select a valid course.");
    lookup={type:"detail",id:body.id};
   }
   return reply(await queryCourseLibrary(lookup,lookup.type==="search"&&body.forceProvider===true,teamId));
  }
  const provider=supportLibraryProvider();
  if(body.provider!==provider||!isProviderCourseId(body.providerCourseId)||typeof body.action!=="string"||!["save","link","remove"].includes(body.action))return fail("Invalid saved course request.");
  const manualId=body.linkedCourseId??null;
  if(manualId!==null&&(!isUuid(manualId)||body.action!=="link"))return fail("Choose a valid existing team course.");
  const admin=createAdminClient();
  if(body.action==="save"){
   const {data,error}=await admin.rpc("course_library_detail",{p_provider:provider,p_course_id:body.providerCourseId});
   const detail=data as unknown as CourseDetail|null;
   if(error||!detail?.versionId||!Array.isArray(detail.tees)||!detail.tees.some(t=>allowedSelections(t).length))return fail("Open a stored course with a valid rated tee before saving.");
  }
  const {data,error}=await admin.rpc("support_library_change",{p_actor:access.data.user.id,p_team:teamId,p_provider:provider,p_course_id:body.providerCourseId,p_action:body.action,p_manual_id:manualId});
  if(error||data!==true)return fail(error?.code==="42501"?"Support access or team course association is not authorized.":error?.code==="23505"?"That existing course is already linked to another library course.":"Could not update saved courses. No partial changes were committed.",error?.code==="42501"?403:400);
  for(const path of ["/support","/support/teams/"+teamId+"/courses","/courses","/course-library","/events","/enter-score"])revalidatePath(path);
  return reply({success:true,message:body.action==="save"?"Saved to "+context.inventory.teamName+"'s courses.":body.action==="remove"?"Saved shortcut removed. Existing courses and scores are unchanged.":"Course link updated. Existing courses and scores are unchanged."});
 }catch(error){
  if(error instanceof CourseProviderError)return fail(error.message,error.status);
  return fail("Support course library request failed.",503);
 }
}
