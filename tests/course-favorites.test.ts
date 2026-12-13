import test from "node:test";
import assert from "node:assert/strict";
import {mergeSavedAndDraftCourses} from "../lib/course-library/favorites";
import {fixtureLookup} from "../lib/course-library/fixtures";
function course(id:string){
  const result=fixtureLookup({type:"detail",id});
  if(result.type!=="detail")throw Error("fixture");
  return result.course;
}
test("same-name courses remain distinct and staged references retain their chosen version",()=>{
  const first={...course("demo0018"),versionId:"first"};
  const staged={...first,versionId:"selected-version"};
  const other=course("demo0019");
  const result=mergeSavedAndDraftCourses([{course:first,linkedCourseId:null,linkedCourseName:null},{course:other,linkedCourseId:null,linkedCourseName:null}],[staged]);
  assert.equal(result.length,2);
  assert.equal(result.find(c=>c.providerCourseId==="demo0018")?.versionId,"selected-version");
  assert.equal(first.versionId,"first");
  assert.equal(result.find(c=>c.providerCourseId==="demo0019")?.courseName,other.courseName);
});
