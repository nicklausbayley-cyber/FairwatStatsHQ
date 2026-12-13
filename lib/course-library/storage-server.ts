import "server-only";
import { createAdminClient } from "../supabase/admin";
import type { Json } from "../supabase/types";
import { CourseProviderError } from "./provider";
import { courseContentHash, courseSearchText, type LibraryStore, type StoredDetail } from "./storage";
import type { CourseSummary } from "./model";

const unavailable=()=>new CourseProviderError(503,"Shared course storage is unavailable. No live lookup was attempted. Contact your administrator.");
// Called only after getCurrentTeam has authorized the request. No arbitrary
// table names, user-supplied SQL, team data or service credentials in responses.
export function createCourseLibraryStore():LibraryStore {
  const db=createAdminClient();
  return {
    async search(provider,query){
      const {data,error}=await db.rpc("course_library_search",{p_provider:provider,p_query:query});
      if(error||!Array.isArray(data))throw unavailable();
      return data as unknown as CourseSummary[];
    },
    async detail(provider,id){
      const {data,error}=await db.rpc("course_library_detail",{p_provider:provider,p_course_id:id});
      if(error)throw unavailable();
      return data as unknown as StoredDetail|null;
    },
    async save(course){
      const {versionId: _version,...payload}=course as typeof course & {versionId?:string};
      const {data,error}=await db.rpc("course_library_save",{
        p_provider:course.provider,p_course_id:course.providerCourseId,p_hash:courseContentHash(course),
        p_search:courseSearchText(course),p_payload:payload as unknown as Json
      });
      if(error||typeof data!=="string")throw unavailable();
      return {...payload,versionId:data};
    },
    async reserve(cap){
      const {data,error}=await db.rpc("course_library_reserve",{p_cap:cap});
      if(error)throw unavailable();
      return data===true;
    }
  };
}
