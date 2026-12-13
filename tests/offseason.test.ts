import test from "node:test";
import assert from "node:assert/strict";
import {normalizeDevelopmentRound,developmentSummary,type DevelopmentCourse} from "../lib/offseason/model";
import {fixtureLookup} from "../lib/course-library/fixtures";
import {selectScorecard} from "../lib/course-library/model";
const playerId="11111111-1111-4111-8111-111111111111";
const base={classification:"off_season",playerId,playedOn:"2026-12-12",eventId:null,holes:9,score:42,par:36,putts:18,fairwaysHit:4,fairwaysPossible:7,greensInRegulation:3,girPossible:9};
const manual:DevelopmentCourse={name:null,teamCourseId:null,scorecard:null,holes:[]};
test("off-season summary strips unrelated input and cannot have an event, season or lineup eligibility",()=>{
  const r=normalizeDevelopmentRound({...base,teamId:"anything"},manual);
  assert.equal(r.classification,"off_season");assert.equal(r.score,42);
  assert.equal("teamId" in r,false);assert.equal("eventId" in r,false);
  for(const invalid of [{eventId:"id"},{seasonId:"id"},{countsTowardLineup:true},{classification:"in_season"},{playedOn:"2026-02-30"},{holes:10},{score:4.5},{fairwaysHit:8}])assert.throws(()=>normalizeDevelopmentRound({...base,...invalid},manual));
});
test("derive off-season totals from the exact immutable rated back-nine scorecard",()=>{
  const detail=fixtureLookup({type:"detail",id:"demo0018"});
  if(detail.type!=="detail")throw Error("fixture");
  const card=selectScorecard(detail.course,"female:0","back_9")!;
  const course:DevelopmentCourse={name:card.courseName,teamCourseId:null,scorecard:card,holes:card.holes};
  const entries=card.holes.map(h=>({...h,score:4,putts:2,fir:h.par===3?null:false,gir:false,penalty:0,girMissDirection:"short"}));
  const r=normalizeDevelopmentRound({...base,score:999,holeEntries:entries},course);
  assert.equal(r.score,36);assert.equal(r.par,36);assert.equal(r.holeEntries[0].holeNumber,10);
  assert.equal(r.course.scorecard?.category,"female");assert.equal(r.putts,18);
  assert.throws(()=>normalizeDevelopmentRound({...base,holeEntries:entries.map((h,i)=>i===0?{...h,par:6}:h)},course));
  assert.throws(()=>normalizeDevelopmentRound({...base,holeEntries:entries.slice(1)},course));
  assert.throws(()=>normalizeDevelopmentRound(base,course));
});
test("development analytics keep nine and eighteen hole averages separate and ignore unknown percentage denominators",()=>{
  const a=normalizeDevelopmentRound(base,manual),b=normalizeDevelopmentRound({...base,holes:18,score:80,par:72,fairwaysHit:5,fairwaysPossible:10},manual);
  const c=normalizeDevelopmentRound({...base,score:38,fairwaysHit:null,fairwaysPossible:null,par:null},manual);
  const s=developmentSummary([a,b,c]);
  assert.equal(s.nine.average,40);assert.equal(s.nine.toPar,6);assert.equal(s.eighteen.average,80);assert.equal(s.fir,900/17);
});
