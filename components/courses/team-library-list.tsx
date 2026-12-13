"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,useEffect} from "react";
import type {SupportCourseTarget} from "../../lib/support/course-library-client";
import type {TeamLibraryCourse,ManualCourseChoice} from "../../lib/course-library/favorites";
import {draftCourseKey} from "../../lib/course-library/drafts";
import {appPanelClassName,secondaryButtonClassName,inputClassName} from "../ui/primitives";

function SavedCourseRow({row,manualCourses,teamId,supportTarget}:{row:TeamLibraryCourse;manualCourses:ManualCourseChoice[];teamId:string;supportTarget?:SupportCourseTarget}){
  const router=useRouter();
  const [linked,setLinked]=useState(row.linkedCourseId??"");
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false);
  useEffect(()=>setLinked(row.linkedCourseId??""),[row.linkedCourseId]);
  async function change(action:"link"|"remove"){
    if(busy)return;
    if(action==="remove"&&!window.confirm("Remove this saved library shortcut? Existing courses, events and scores will not be changed."))return;
    setBusy(true);setMessage("");setFailed(false);
    try{
      const response=await fetch(supportTarget?"/api/support/course-library":"/api/team-library",{method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({teamId,provider:row.course.provider,providerCourseId:row.course.providerCourseId,action,linkedCourseId:action==="link"?linked||null:null})});
      const result=await response.json();
      if(!response.ok||!result.success)throw Error(result.message??"Could not update saved course.");
      setMessage(result.message);router.refresh();
    }catch(error){setFailed(true);setMessage(error instanceof Error?error.message:"Could not update saved course.");}
    finally{setBusy(false);}
  }
  return <div className="space-y-3 rounded-md border border-slate-200 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{row.course.courseName}</p>
      <p className="text-sm text-slate-600">{[row.course.location.city,row.course.location.state].filter(Boolean).join(", ")} · {row.course.tees.length} rated tee configurations</p>
      <p className="text-xs text-slate-500">{row.linkedCourseName?"Linked to existing course: "+row.linkedCourseName:"Saved library reference · no manual duplicate created"}</p>
    </div><button className={secondaryButtonClassName} type="button" disabled={busy} onClick={()=>void change("remove")}>Remove saved course</button></div>
    <label className="block space-y-1"><span className="text-sm font-semibold">Link existing manual course (optional)</span>
      <select aria-label={"Link existing manual course to "+row.course.courseName} className={inputClassName} value={linked} disabled={busy} onChange={e=>setLinked(e.target.value)}>
        <option value="">No link</option>{manualCourses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
    <p className="text-xs text-slate-500">Confirm the course and location match. This link is a shortcut only; it does not replace holes, tees, events or historic scores.</p>
    <button type="button" className={secondaryButtonClassName} disabled={busy||linked===(row.linkedCourseId??"")} onClick={()=>void change("link")}>Save course link</button>
    {message?<p role={failed?"alert":"status"} className={failed?"text-sm text-red-700":"text-sm text-green-800"}>{message}</p>:null}
  </div>;
}
export function TeamLibraryList({rows,manualCourses,teamId,error,supportTarget}:{rows:TeamLibraryCourse[];manualCourses:ManualCourseChoice[];teamId:string;error:string|null;supportTarget?:SupportCourseTarget}){
  return <section className={appPanelClassName+" space-y-3 p-4 sm:p-6"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{supportTarget?"Manage "+supportTarget.name+"'s saved courses":"My Team's Courses — saved library"}</h2>{supportTarget?null:<Link href="/course-library" className={secondaryButtonClassName}>Browse library</Link>}</div>
    <p className="text-sm text-slate-600">Saved shortcuts to shared course and tee references. Your existing manual courses remain in the course manager below.</p>
    {error?<p role="alert" className="text-sm text-amber-800">{error}</p>:rows.length?rows.map(row=><SavedCourseRow key={draftCourseKey(row.course)} row={row} manualCourses={manualCourses} teamId={teamId} supportTarget={supportTarget}/>):<p className="text-sm text-slate-500">No saved library courses yet.</p>}
  </section>;
}
