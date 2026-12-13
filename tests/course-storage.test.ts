import assert from "node:assert/strict";
import test from "node:test";
import {fixtureLookup} from "../lib/course-library/fixtures";
import {courseContentHash,courseSearchText,configuredCallCap,lookupWithStorage,type LibraryStore,type StoredDetail,type LibraryProvider} from "../lib/course-library/storage";
import type {CourseDetail} from "../lib/course-library/model";
import type {ProviderRequest} from "../lib/course-library/provider";

function fakeStore(){
  const rows=new Map<string,StoredDetail>();
  let saved=0,reserved=0,allowed=true;
  const store:LibraryStore={
    async search(provider,query){return [...rows.values()].filter(c=>c.provider===provider&&courseSearchText(c).includes(query)).map(({tees:_tees,versionId:_id,...summary})=>summary)},
    async detail(provider,id){return rows.get(provider+":"+id)??null},
    async save(course){const row={...structuredClone(course),versionId:String(++saved)};rows.set(course.provider+":"+course.providerCourseId,row);return row},
    async reserve(){reserved++;return allowed}
  };
  return {store,rows,stats:()=>({saved,reserved}),deny:()=>{allowed=false}};
}
function fakeDetail(id="demo0018"):CourseDetail{
  const r=fixtureLookup({type:"detail",id});
  if(r.type!=="detail")throw Error("fixture mismatch");
  return r.course;
}
test("database-first course discovery and details can be reused without source calls",async()=>{
  const f=fakeStore();let calls=0;
  const opts={provider:"fixture" as const,store:f.store,cap:0,fetchSource:async(r:ProviderRequest)=>{calls++;return fixtureLookup(r)}};
  const first=await lookupWithStorage({type:"search",query:"Fairway Demo"},opts);
  assert.equal(first.type,"search");
  await lookupWithStorage({type:"detail",id:"demo0018"},opts);
  assert.equal(calls,2);
  const saved=await lookupWithStorage({type:"search",query:"Fairway Demo"},opts);
  assert.equal(saved.source,"library");
  const detail=await lookupWithStorage({type:"detail",id:"demo0018"},opts);
  assert.equal(detail.source,"library");assert.equal(calls,2);
  assert.deepEqual(f.stats(),{saved:1,reserved:0});
  const extra=await lookupWithStorage({type:"search",query:"Fairway Demo"},{...opts,forceProvider:true});
  if(extra.type!=="search")throw Error("search mismatch");
  assert.equal(extra.courses.length,3);assert.equal(calls,3);
});
test("quota denial prevents any live fetch; fixture and live namespaces do not collide",async()=>{
  const f=fakeStore();await f.store.save(fakeDetail());f.deny();
  const opts={provider:"golfcourseapi" as const,store:f.store,cap:8,fetchSource:async()=>{throw Error("must not contact source")}};
  await assert.rejects(lookupWithStorage({type:"detail",id:"demo0018"},opts),/budget reached/);
  assert.equal(f.stats().reserved,1);
});
test("version hashes retain all tee information and change when a rating changes",()=>{
  const c=fakeDetail();const hash=courseContentHash(c);
  const reversed=Object.fromEntries(Object.entries(c).reverse()) as CourseDetail;
  assert.equal(courseContentHash(reversed),hash);
  c.tees.find(t=>t.category==="female")!.ratings.full.courseRating=75;
  assert.notEqual(courseContentHash(c),hash);
});
test("live request cap defaults conservatively and requires explicit Pro plan",()=>{
  assert.equal(configuredCallCap(undefined,undefined),8);
  assert.equal(configuredCallCap("free","9000"),8);
  assert.equal(configuredCallCap("pro","9000"),9000);
  assert.equal(configuredCallCap("pro","10000"),8);
  assert.equal(configuredCallCap("free","0"),0);
});
