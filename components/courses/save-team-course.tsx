"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import type {CourseDetail} from "../../lib/course-library/model";
import {primaryButtonClassName} from "../ui/primitives";
export function SaveTeamCourse({course,teamId,saved}:{course:CourseDetail;teamId:string;saved:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[message,setMessage]=useState("");
  async function save(){
    if(busy||saved||done)return;
    setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/team-library",{method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({teamId,provider:course.provider,providerCourseId:course.providerCourseId,action:"save"})});
      const result=await response.json();
      if(!response.ok||!result.success)throw Error(result.message??"Could not save course.");
      setDone(true);setMessage(result.message);router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:"Could not save course.");}
    finally{setBusy(false);}
  }
  return <div className="space-y-2 rounded-md border border-green-200 bg-green-50 p-3">
    <button type="button" className={primaryButtonClassName} disabled={busy||saved||done} onClick={()=>void save()}>{saved||done?"Saved to My Team's Courses":busy?"Saving...":"Save to My Team's Courses"}</button>
    <p className="text-xs text-slate-600">Save all rated tees as one shared reference. No new manual course or scorecard replacement.</p>
    {message?<p role="status" className="text-sm">{message}</p>:null}
  </div>;
}
