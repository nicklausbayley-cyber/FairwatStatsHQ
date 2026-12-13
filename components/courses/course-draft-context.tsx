"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { CourseDetail } from "../../lib/course-library/model";
import { draftCourseKey, stageDraftCourse } from "../../lib/course-library/drafts";

type DraftContext = {
  courses: CourseDetail[];
  stage: (course: CourseDetail) => void;
  remove: (key: string) => void;
};
const Context = createContext<DraftContext | null>(null);

// The caller keys this provider by verified account and selected team.
// Memory only: no database, localStorage, sessionStorage or provider requests.
export function CourseDraftProvider({ children }: { children: ReactNode }) {
  const [courses, setCourses] = useState<CourseDetail[]>([]);
  return <Context.Provider value={{
    courses,
    stage: course => setCourses(current => stageDraftCourse(current, course)),
    remove: key => setCourses(current => current.filter(c => draftCourseKey(c) !== key))
  }}>{children}</Context.Provider>;
}
export function useCourseDrafts() { return useContext(Context); }
