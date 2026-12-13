import type {CourseDetail} from "./model";
import {draftCourseKey} from "./drafts";
export type TeamLibraryCourse={course:CourseDetail;linkedCourseId:string|null;linkedCourseName:string|null};
export type ManualCourseChoice={id:string;name:string};
export function mergeSavedAndDraftCourses(saved:TeamLibraryCourse[],drafts:CourseDetail[]){
  const all=new Map(saved.map(row=>[draftCourseKey(row.course),row.course]));
  // A deliberately selected in-session version should not silently change.
  for(const course of drafts)all.set(draftCourseKey(course),course);
  return [...all.values()];
}
