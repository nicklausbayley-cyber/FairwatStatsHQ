import { createHash } from "node:crypto";
import { cleanSearch, allowedSelections, type CourseDetail, type CourseSummary } from "./model";
import { CourseProviderError, type ProviderRequest } from "./provider";

export type StoredDetail = CourseDetail & { versionId: string };
export type LibraryProvider = CourseDetail["provider"];
export type LibraryLookup =
  | {type:"search";courses:CourseSummary[];source?:"library"|"provider"|"fixture"}
  | {type:"detail";course:CourseDetail|StoredDetail;source?:"library"|"provider"|"fixture"};
export interface LibraryStore {
  search(provider:LibraryProvider,query:string):Promise<CourseSummary[]>;
  detail(provider:LibraryProvider,id:string):Promise<StoredDetail|null>;
  save(course:CourseDetail):Promise<StoredDetail>;
  reserve(cap:number):Promise<boolean>;
}
export function librarySearchText(value:string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"").replace(/[^\p{L}\p{N}]/gu,"");
}
export function courseSearchText(course:CourseDetail) {
  return [course.courseName,course.clubName,course.location.city,course.location.state,course.location.country,course.location.address].filter(Boolean).map(v=>librarySearchText(v!)).join(" ");
}
// The whole immutable reference version contains all rated tee layouts. Tee
// keys are only meaningful inside that version. Do not use them alone as IDs.
function canonical(value:unknown):string {
  if (Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
  if (value && typeof value==="object") {
    const row=value as Record<string,unknown>;
    return "{"+Object.keys(row).filter(k=>row[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(row[k])).join(",")+"}";
  }
  return JSON.stringify(value) ?? "null";
}
export function courseContentHash(course:CourseDetail) {
  const {versionId: _version, ...payload}=course as CourseDetail & {versionId?:string};
  return createHash("sha256").update(canonical(payload)).digest("hex");
}
export function configuredCallCap(plan:string|undefined,value:string|undefined) {
  const max=plan==="pro"?9000:18;
  const n=Number(value??"8");
  return Number.isInteger(n)&&n>=0&&n<=max?n:8;
}

export async function lookupWithStorage(
  request:ProviderRequest, options:{
    provider:LibraryProvider;store:LibraryStore;fetchSource:(request:ProviderRequest)=>Promise<LibraryLookup>;
    cap:number;forceProvider?:boolean;
  }
):Promise<LibraryLookup> {
  const {store,provider,cap,fetchSource}=options;
  if(request.type==="search"){
    const query=cleanSearch(request.query);
    if(!query)throw new CourseProviderError(400,"Enter a valid course name.");
    const normalized=librarySearchText(query);
    const local=normalized.length>=3?await store.search(provider,normalized):[];
    if(local.length&&!options.forceProvider)return {type:"search",courses:local,source:"library"};
    if(provider!=="fixture"&&!await store.reserve(cap))throw new CourseProviderError(429,"Application request budget reached. Try again later or check your API usage.");
    const remote=await fetchSource(request);
    if(remote.type!=="search")throw new CourseProviderError(502,"Unexpected course search result.");
    // A local name match is not proof that no other similarly named course exists.
    const unique=new Map<string,CourseSummary>();
    for(const c of [...remote.courses,...local])if(c.provider===provider&&!unique.has(c.providerCourseId))unique.set(c.providerCourseId,c);
    return {type:"search",courses:[...unique.values()].slice(0,25),source:provider==="fixture"?"fixture":"provider"};
  }
  const local=await store.detail(provider,request.id);
  if(local)return {type:"detail",course:local,source:"library"};
  if(provider!=="fixture"&&!await store.reserve(cap))throw new CourseProviderError(429,"Application request budget reached. Try again later or check your API usage.");
  const remote=await fetchSource(request);
  if(remote.type!=="detail"||remote.course.provider!==provider||remote.course.providerCourseId!==request.id)throw new CourseProviderError(502,"Unexpected course details.");
  // Do not permanently ingest a wholly unusable provider record.
  if(!remote.course.tees.some(t=>allowedSelections(t).length))return remote;
  return {type:"detail",course:await store.save(remote.course),source:provider==="fixture"?"fixture":"provider"};
}
