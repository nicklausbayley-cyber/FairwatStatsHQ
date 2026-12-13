import assert from "node:assert/strict";
import test from "node:test";
import { fixtureLookup } from "../lib/course-library/fixtures";
import { chooseDraftCourse, chooseDraftTee, draftCourseKey, draftScorecard, stageDraftCourse } from "../lib/course-library/drafts";
import type { CourseDetail } from "../lib/course-library/model";

function detail(id: string): CourseDetail {
  const result = fixtureLookup({type:"detail",id});
  if (result.type !== "detail") throw new Error("Unexpected fixture result");
  return result.course;
}
test("synthetic lookup returns fictional multi-course matches and separate rated tees", () => {
  const result = fixtureLookup({type:"search",query:"Fairway Demo"});
  if (result.type !== "search") throw new Error("Unexpected fixture result");
  assert.equal(result.courses.length,3);
  assert.ok(result.courses.every(c=>c.provider==="fixture"));
  assert.equal(detail("demo0018").tees.length,4);
  assert.throws(()=>detail("notfound"));
});
test("stage all tee variants under one course identity without duplicating or silently replacing it", () => {
  const course = detail("demo0018");
  const drafts = stageDraftCourse([],course);
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].tees.length,4);
  course.tees[0].holes[0].par=6;
  assert.notEqual(drafts[0].tees[0].holes[0].par,6);
  assert.equal(stageDraftCourse(drafts,course),drafts);
  const other=detail("demo0019");
  assert.equal(stageDraftCourse(drafts,other).length,2);
  assert.equal(stageDraftCourse([], {...course,tees:[]}).length,0);
});
test("event draft uses exact rating category and back nine; changing tee resets hole selection", () => {
  const course = detail("demo0018");
  const drafts = stageDraftCourse([],course);
  let choice=chooseDraftCourse(drafts,draftCourseKey(course));
  assert.equal(draftScorecard(drafts,choice),null);
  choice=chooseDraftTee(drafts,choice,"female:0");
  assert.equal(choice.selection,"");
  const card=draftScorecard(drafts,{...choice,selection:"back_9"})!;
  assert.equal(card.category,"female");
  assert.equal(card.teeName,"White");
  assert.equal(card.rating.courseRating,37.1);
  assert.deepEqual(card.holes.map(h=>h.holeNumber),[10,11,12,13,14,15,16,17,18]);
  assert.equal(card.par,36);
  assert.equal(draftScorecard([], {...choice,selection:"back_9"}),null);
  assert.equal(chooseDraftTee(drafts,{...choice,selection:"back_9"},"male:1").selection,"");
});
test("true nine-hole course cannot be used for back nine or 18 holes", () => {
  const course=detail("demo0009");
  const drafts=stageDraftCourse([],course);
  const choice=chooseDraftTee(drafts,chooseDraftCourse(drafts,draftCourseKey(course)),"male:0");
  assert.equal(choice.selection,"front_9");
  assert.equal(draftScorecard(drafts,choice)?.holes.length,9);
  assert.equal(draftScorecard(drafts,{...choice,selection:"back_9"}),null);
  assert.equal(draftScorecard(drafts,{...choice,selection:"full_18"}),null);
});
