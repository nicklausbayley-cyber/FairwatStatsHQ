"use client";

import Link from "next/link";
import { allowedSelections } from "../../lib/course-library/model";
import { chooseDraftCourse, chooseDraftTee, draftCourseKey, draftScorecard, type DraftChoice } from "../../lib/course-library/drafts";
import { eventHoleSelectionLabel, type EventHoleSelection } from "../../lib/events/hole-selection";
import type { CourseDetail } from "../../lib/course-library/model";
import { inputClassName } from "../ui/primitives";

export function DraftEventCourseFields({ courses, value, onChange, localWrites=false,productionWrites=false }: {
  localWrites?: boolean;
  productionWrites?: boolean;
  courses: CourseDetail[]; value: DraftChoice; onChange: (value: DraftChoice) => void;
}) {
  const selected = courses.find(c => draftCourseKey(c) === value.courseKey);
  const tee = selected?.tees.find(t => t.key === value.teeKey);
  const options = tee ? allowedSelections(tee) : [];
  const card = draftScorecard(courses, value);
  const number = (n: number | null) => n === null ? "—" : n.toLocaleString("en-US");
  return <div className="space-y-3 rounded-lg border border-green-200 bg-green-50/30 p-4 md:col-span-2 xl:col-span-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-semibold text-green-900">{productionWrites?"Course library":"Course library — event draft"}</p>
      <Link href="/course-library" className="text-sm font-semibold text-green-800 underline">Find another course</Link>
    </div>
    <p className="text-xs text-slate-600">{productionWrites?"Select a saved course and its rated tees. Use manual entry for your existing courses.":localWrites?"Staged courses use no additional API requests. Opt in above to save the selected scorecard with a local test event.":"Staged course and tee selections use no additional API requests. This draft cannot save an event or player score."}</p>
    <label className="block space-y-1">
      <span className="text-sm font-semibold">Course source</span>
      <select aria-label="Course source" className={inputClassName} value={value.courseKey} onChange={e => onChange(chooseDraftCourse(courses,e.target.value))}>
        <option value="">Use existing team course / manual entry</option>
        {courses.map(c => <option key={draftCourseKey(c)} value={draftCourseKey(c)}>{c.courseName} — {c.location.city ?? "Unknown location"}, {c.location.state ?? "—"}</option>)}
        {value.courseKey && !selected ? <option value={value.courseKey}>Course no longer staged — choose again</option> : null}
      </select>
    </label>
    {selected ? <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1">
        <span className="text-sm font-semibold">Rated tees</span>
        <select aria-label="Rated tees" required className={inputClassName} value={value.teeKey} onChange={e => onChange(chooseDraftTee(courses,value,e.target.value))}>
          <option value="">Choose tees</option>
          {(["male","female"] as const).map(category => <optgroup key={category} label={category === "male" ? "Men's ratings" : "Women's ratings"}>
            {selected.tees.filter(t => t.category === category).map(t => <option key={t.key} value={t.key} disabled={!allowedSelections(t).length}>{t.name} — {t.holes.length} holes{t.issues.length ? " (verify data)" : ""}</option>)}
          </optgroup>)}
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-sm font-semibold">Holes played</span>
        <select aria-label="Holes played" required className={inputClassName} value={value.selection} disabled={!options.length || options.length === 1} onChange={e => onChange({...value,selection:e.target.value as EventHoleSelection | ""})}>
          {options.length !== 1 ? <option value="">Choose holes</option> : null}
          {options.map(option => <option key={option} value={option}>{eventHoleSelectionLabel(option, tee?.holes.length === 9)}</option>)}
        </select>
      </label>
    </div> : null}
    {card ? <div className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
      <p className="font-semibold">{card.courseName} · {card.teeName} · {card.category === "male" ? "Men's rating" : "Women's rating"}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Par",card.par],["Yards",card.yardage],["Rating",card.rating.courseRating],["Slope",card.rating.slopeRating]].map(([label,n]) => <div key={String(label)} className="rounded bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><p className="font-semibold">{number(n as number | null)}</p></div>)}
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">Event draft scorecard</caption>
        <thead><tr>{["Hole","Par","Yardage","Handicap"].map(h => <th key={h} scope="col" className="px-2 py-1">{h}</th>)}</tr></thead>
        <tbody>{card.holes.map(h => <tr key={h.holeNumber} className="border-t border-slate-100"><td className="px-2 py-1">{h.holeNumber}</td><td className="px-2 py-1">{h.par}</td><td className="px-2 py-1">{number(h.yardage)}</td><td className="px-2 py-1">{number(h.handicap)}</td></tr>)}</tbody>
      </table></div>
      <p className="text-xs text-slate-500">Scorecard for this exact tee and hole selection. Verify against the actual course before saving.</p>
    </div> : null}
  </div>;
}
