import { allowedSelections, selectScorecard, type CourseDetail, type HoleSelection } from "./model";

export const MAX_DRAFT_COURSES = 12;
export type DraftChoice = { courseKey: string; teeKey: string; selection: HoleSelection | "" };
export const emptyDraftChoice: DraftChoice = { courseKey: "", teeKey: "", selection: "" };

export function draftCourseKey(course: CourseDetail): string {
  return course.provider + ":" + course.providerCourseId;
}
export function stageDraftCourse(courses: CourseDetail[], course: CourseDetail): CourseDetail[] {
  if (!course.tees.some(t => allowedSelections(t).length)) return courses;
  const key = draftCourseKey(course);
  // Do not silently replace a selected course's reference layout.
  if (courses.some(c => draftCourseKey(c) === key) || courses.length >= MAX_DRAFT_COURSES) return courses;
  return [...courses, structuredClone(course)];
}
export function chooseDraftCourse(courses: CourseDetail[], key: string): DraftChoice {
  const course = courses.find(c => draftCourseKey(c) === key);
  return course ? { courseKey: key, teeKey: "", selection: "" } : { ...emptyDraftChoice };
}
export function chooseDraftTee(courses: CourseDetail[], choice: DraftChoice, teeKey: string): DraftChoice {
  const course = courses.find(c => draftCourseKey(c) === choice.courseKey);
  const tee = course?.tees.find(t => t.key === teeKey);
  const options = tee ? allowedSelections(tee) : [];
  return { ...choice, teeKey: options.length ? teeKey : "", selection: options.length === 1 ? options[0] : "" };
}
export function draftScorecard(courses: CourseDetail[], choice: DraftChoice) {
  const course = courses.find(c => draftCourseKey(c) === choice.courseKey);
  return course && choice.selection ? selectScorecard(course, choice.teeKey, choice.selection) : null;
}
