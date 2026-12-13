"use client";

import type {TeamLibraryCourse} from "../../lib/course-library/favorites";
import type {SupportCourseTarget} from "../../lib/support/course-library-client";
import {SaveTeamCourse} from "./save-team-course";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useCourseDrafts } from "./course-draft-context";
import { draftCourseKey, MAX_DRAFT_COURSES } from "../../lib/course-library/drafts";
import { allowedSelections, cleanSearch, compactSearch, selectScorecard, type CourseDetail, type CourseSummary, type HoleSelection, type CourseScorecard } from "../../lib/course-library/model";
import { appPanelClassName, inputClassName, primaryButtonClassName, secondaryButtonClassName } from "../ui/primitives";

type LookupResult = { type: "search"; courses: CourseSummary[]; source?: "library" | "provider" | "fixture" } | { type: "detail"; course: CourseDetail };
async function lookup(body: { type: "search"; query: string; forceProvider?: boolean } | { type: "detail"; id: string }, supportTarget?:SupportCourseTarget): Promise<LookupResult> {
  const response = await fetch(supportTarget?"/api/support/course-library":"/api/course-library", {
    method: "POST", mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", "X-FSHQ-Course-Library": "1" }, body: JSON.stringify(supportTarget?{...body,teamId:supportTarget.id}:body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Course lookup failed.");
  if (data.type !== body.type) throw new Error("Unexpected course lookup response.");
  return data;
}
function locationText(course: CourseSummary) {
  return [course.location.city, course.location.state, course.location.country].filter(Boolean).join(", ") ||
    course.location.address || "Location not supplied";
}
const selectionLabel = (selection: HoleSelection, count: number) =>
  selection === "full_18" ? "Full 18" : selection === "back_9" ? "Back 9" : count === 9 ? "All 9" : "Front 9";
const show = (n: number | null) => n === null ? "—" : n.toLocaleString("en-US");

export function CourseLibraryBrowser({fixtureMode = false, storageMode = false, onUseScorecard,savedCourses=[],favoriteTeamId,productionMode=false,supportTarget}: {fixtureMode?: boolean; storageMode?: boolean; onUseScorecard?: (card: CourseScorecard) => void; savedCourses?:TeamLibraryCourse[];favoriteTeamId?:string;productionMode?:boolean;supportTarget?:SupportCourseTarget}) {
  const teamDrafts = useCourseDrafts();
  const drafts=supportTarget?undefined:teamDrafts;
  const [hydrated,setHydrated]=useState(false);
  useEffect(()=>setHydrated(true),[]);
  const [sessionDetails, setSessionDetails] = useState<CourseDetail[]>([]);
  const [query, setQuery] = useState("");
  const [lastQuery, setLastQuery] = useState("");
  const [results, setResults] = useState<CourseSummary[]>([]);
  const [detail, setDetail] = useState<CourseDetail | null>(null);
  const [teeKey, setTeeKey] = useState("");
  const [selection, setSelection] = useState<HoleSelection>("front_9");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [source, setSource] = useState<"library" | "provider" | "fixture" | undefined>();
  const tee = detail?.tees.find(t => t.key === teeKey);
  const options = tee ? allowedSelections(tee) : [];
  const scorecard = detail ? selectScorecard(detail, teeKey, selection) : null;
  const retry = searched && !results.length ? compactSearch(lastQuery) : null;

  async function search(value: string, forceProvider = false) {
    if (busy) return;
    const q = cleanSearch(value);
    if (!q) { setError("Enter at least three characters (up to 80)."); return; }
    setQuery(q); setLastQuery(q); setBusy(true); setError(""); setDetail(null);
    setTeeKey(""); setResults([]); setSearched(false); setSource(undefined);
    try {
      const result = await lookup({ type: "search", query: q, forceProvider },supportTarget);
      if (result.type !== "search") throw new Error("Unexpected search result.");
      setResults(result.courses); setSource(result.source); setSearched(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Search failed."); }
    finally { setBusy(false); }
  }
  async function openCourse(id: string) {
    if (busy) return;
    setBusy(true); setError(""); setDetail(null); setTeeKey("");
    try {
      const cached = [...(drafts?.courses ?? []), ...sessionDetails,...savedCourses.map(r=>r.course)].find(c => c.providerCourseId === id && c.provider === (fixtureMode ? "fixture" : "golfcourseapi"));
      const result: LookupResult = cached ? {type:"detail",course:cached} : await lookup({ type: "detail", id },supportTarget);
      if (result.type !== "detail") throw new Error("Unexpected course result.");
      setDetail(result.course);
      if (!cached) setSessionDetails(current => [...current.filter(c => draftCourseKey(c) !== draftCourseKey(result.course)), result.course].slice(-12));
      const first = result.course.tees.find(t => allowedSelections(t).length > 0) ?? result.course.tees[0];
      setTeeKey(first?.key ?? "");
      setSelection(first ? allowedSelections(first)[0] ?? "front_9" : "front_9");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load course."); }
    finally { setBusy(false); }
  }
  function changeTee(key: string) {
    setTeeKey(key);
    const chosen = detail?.tees.find(t => t.key === key);
    const allowed = chosen ? allowedSelections(chosen) : [];
    setSelection(allowed.includes(selection) ? selection : allowed[0] ?? "front_9");
  }

  return (
    <div className="space-y-5">
      <div className={appPanelClassName + " space-y-4 p-4 sm:p-6"}>
        {savedCourses.length?<section className="space-y-2"><h2 className="font-semibold">{supportTarget?supportTarget.name+" — saved courses":"My Team's Courses — saved library"}</h2><p className="text-xs text-slate-500">Open saved courses without a provider lookup.</p>{savedCourses.map(row=><button key={draftCourseKey(row.course)} type="button" className={secondaryButtonClassName} disabled={!hydrated||busy} onClick={()=>void openCourse(row.course.providerCourseId)}>{row.course.courseName} · {locationText(row.course)}</button>)}</section>:null}
        <form className="space-y-2" onSubmit={e => { e.preventDefault(); void search(query); }}>
          <label htmlFor="course-query" className="block text-sm font-semibold">Search course or club name</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input id="course-query" className={inputClassName} value={query} onChange={e => setQuery(e.target.value)}
              placeholder={fixtureMode ? "e.g. Fairway Demo" : "e.g. Coyote Crossing"} maxLength={80} disabled={!hydrated || busy} />
            <button className={primaryButtonClassName} disabled={!hydrated || busy || !cleanSearch(query)} type="submit">Search</button>
          </div>
        </form>
        <p className="text-xs text-slate-500">{fixtureMode ? "Fictional fixture mode · zero GolfCourseAPI requests. Search Fairway Demo." : storageMode ? "Stored courses require no provider requests. New course search and detail lookups use the API." : "Search and first course lookup use provider requests. Reopening loaded courses, staging, and switching tees use no additional requests."}</p>
        {busy ? <p role="status" className="text-sm text-slate-600">Loading course data…</p> : null}
        {error ? <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{error}</p> : null}
        {searched && !results.length ? <div className="space-y-2 text-sm text-slate-600">
          <p>No matching courses. Try an alternate spelling or club name. Manual course setup remains available.</p>
          {retry ? <button type="button" className={secondaryButtonClassName} disabled={busy} onClick={() => void search(retry)}>Try “{retry}”</button> : null}
        </div> : null}
        {storageMode && source === "library" ? <div className="rounded-md bg-green-50 p-3 text-sm text-green-900 space-y-2"><p>Found in the shared library · no live provider request.</p><button type="button" className={secondaryButtonClassName} disabled={busy} onClick={()=>void search(lastQuery,true)}>Search for more courses with this name</button></div> : null}
        {results.length ? <div className="space-y-2">
          <h2 className="font-semibold">Search results ({results.length})</h2>
          {results.map(course => <button key={course.providerCourseId} type="button" disabled={busy}
            aria-pressed={detail?.providerCourseId === course.providerCourseId} onClick={() => void openCourse(course.providerCourseId)}
            className={"block w-full rounded-md border p-3 text-left hover:bg-green-50 disabled:opacity-60 " + (detail?.providerCourseId === course.providerCourseId ? "border-green-700 bg-green-50" : "border-slate-200")}>
            <span className="block font-semibold text-slate-900">{course.courseName}</span>
            {course.clubName !== course.courseName ? <span className="block text-sm text-slate-600">{course.clubName}</span> : null}
            <span className="block text-sm text-slate-600">{locationText(course)}</span>
            <span className="block text-xs text-slate-500">{course.teeCounts.male} men's / {course.teeCounts.female} women's rated tees</span>
          </button>)}
        </div> : null}
      </div>
      {detail ? <div className={appPanelClassName + " space-y-4 p-4 sm:p-6"}>
        <h2 className="text-xl font-semibold">{detail.courseName}</h2>
        <p className="text-sm text-slate-600">{locationText(detail)}</p>
        <p className="text-xs text-slate-500">Source: {detail.provider === "fixture" ? "Fictional test data" : "GolfCourseAPI"} · {detail.providerCourseId} · verify against the course scorecard.</p>
        {favoriteTeamId&&detail.versionId&&detail.tees.some(t=>allowedSelections(t).length)?<SaveTeamCourse key={draftCourseKey(detail)} course={detail} teamId={favoriteTeamId} supportTarget={supportTarget} saved={savedCourses.some(r=>draftCourseKey(r.course)===draftCourseKey(detail))}/>:null}
        {!onUseScorecard && drafts && detail.tees.some(t => allowedSelections(t).length) ? <div className="space-y-2 rounded-md border border-green-200 bg-green-50 p-3">
          <p className="text-sm text-green-900">Stage all {detail.tees.length} rated tee configurations together in the temporary working library. Invalid layouts remain unavailable for event selection.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButtonClassName}
              disabled={drafts.courses.some(c => draftCourseKey(c) === draftCourseKey(detail)) || drafts.courses.length >= MAX_DRAFT_COURSES}
              onClick={() => drafts.stage(detail)}>
              {drafts.courses.some(c => draftCourseKey(c) === draftCourseKey(detail)) ? "Course staged" : "Add to working library (preview)"}
            </button>
            {drafts.courses.some(c => draftCourseKey(c) === draftCourseKey(detail)) ? <Link href="/events" className={secondaryButtonClassName}>Configure event draft</Link> : null}
          </div>
          <p className="text-xs text-slate-600">No permanent import, no additional provider requests. The working library clears on full reload or team/account change.</p>
        </div> : null}
        {!detail.tees.length ? <p role="status">No tee information supplied. Use manual course setup.</p> : <>
          <label htmlFor="library-tee" className="block text-sm font-semibold">Select rated tees</label>
          <select id="library-tee" value={teeKey} onChange={e => changeTee(e.target.value)} className={inputClassName}>
            {(["male", "female"] as const).map(category => <optgroup key={category} label={category === "male" ? "Men's ratings" : "Women's ratings"}>
              {detail.tees.filter(t => t.category === category).map(t => <option key={t.key} value={t.key}>
                {t.name} — {t.holes.length} holes{t.issues.length ? " (verify data)" : ""}
              </option>)}
            </optgroup>)}
          </select>
          {tee?.issues.length ? <div role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Scorecard requires manual verification</p>
            <ul className="list-disc pl-5">{tee.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
          </div> : null}
          {options.length ? <fieldset className="space-y-2"><legend className="text-sm font-semibold">Holes played</legend>
            <div className="flex flex-wrap gap-2">{options.map(o =>
              <button key={o} type="button" aria-pressed={selection === o} onClick={() => setSelection(o)}
                className={selection === o ? primaryButtonClassName : secondaryButtonClassName}>{selectionLabel(o, tee!.holes.length)}</button>
            )}</div>
          </fieldset> : null}
          {scorecard ? <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[["Par", show(scorecard.par)], ["Yards", show(scorecard.yardage)], ["Rating", show(scorecard.rating.courseRating)], ["Slope", show(scorecard.rating.slopeRating)]].map(([name,value]) =>
                <div key={name} className="rounded-md bg-slate-50 p-3"><p className="text-xs text-slate-600">{name}</p><p className="text-lg font-bold">{value}</p></div>)}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Selected tee scorecard</caption>
                <thead className="border-b text-slate-600"><tr>{["Hole","Par","Yards","Handicap"].map(h => <th key={h} scope="col" className="px-2 py-2">{h}</th>)}</tr></thead>
                <tbody>{scorecard.holes.map(h => <tr key={h.holeNumber} className="border-b border-slate-100">
                  <td className="px-2 py-2">{h.holeNumber}</td><td className="px-2 py-2">{h.par}</td><td className="px-2 py-2">{show(h.yardage)}</td><td className="px-2 py-2">{show(h.handicap)}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {onUseScorecard ? <button type="button" className={primaryButtonClassName} onClick={()=>onUseScorecard(structuredClone(scorecard))}>{productionMode?"Use this scorecard":"Use this scorecard (preview)"}</button> : null}
            <p className="text-xs text-slate-500">Missing provider values are shown as —, not estimated. Changing the displayed tee does not edit any saved course or historical scorecard.</p>
          </> : null}
        </>}
      </div> : null}
    </div>
  );
}
