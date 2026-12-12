"use client";

import Link from "next/link";
import { allowedSelections } from "../../lib/course-library/model";
import { draftCourseKey } from "../../lib/course-library/drafts";
import { useCourseDrafts } from "./course-draft-context";
import { appPanelClassName, secondaryButtonClassName } from "../ui/primitives";

export function CourseDraftList() {
  const drafts = useCourseDrafts();
  if (!drafts) return null;
  return <section className={appPanelClassName + " space-y-3 p-4 sm:p-6"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Working course library (preview)</h2>
      <Link href="/course-library" className={secondaryButtonClassName}>Find a course</Link>
    </div>
    <p className="text-sm text-slate-600">One entry per course, including all rated tee configurations. Temporary browser memory only; cleared on full reload, sign-out or team change. Nothing is imported into your saved team courses.</p>
    {!drafts.courses.length ? <p className="text-sm text-slate-500">No courses staged. Search the library and add a course to your working list.</p> : <>
      {drafts.courses.map(course => <div key={draftCourseKey(course)} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 p-3">
        <div><p className="font-semibold">{course.courseName}</p>
          <p className="text-sm text-slate-600">{[course.location.city,course.location.state].filter(Boolean).join(", ")} · {course.tees.length} rated tee configurations</p>
          <p className="text-xs text-slate-500">{course.tees.filter(t => allowedSelections(t).length).length} usable · {course.provider === "fixture" ? "Fictional test data" : "GolfCourseAPI preview"}</p>
        </div>
        <button type="button" className={secondaryButtonClassName} onClick={() => drafts.remove(draftCourseKey(course))}>Remove</button>
      </div>)}
      <Link href="/events" className={secondaryButtonClassName}>Configure an event draft</Link>
    </>}
  </section>;
}
