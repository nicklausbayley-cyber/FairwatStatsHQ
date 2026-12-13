"use client";
import {useState,type FormEvent} from "react";
import type {EventListRow} from "../../lib/events/events";
import type {CourseScorecard} from "../../lib/course-library/model";
import type {TeamLibraryCourse} from "../../lib/course-library/favorites";
import {manageLibraryRecord} from "../../lib/course-library/management-client";
import {HistoricalScorecard} from "../courses/historical-scorecard";
import {CourseLibraryBrowser} from "../courses/course-library-browser";
import {inputClassName,primaryButtonClassName,secondaryButtonClassName,Message} from "../ui/primitives";

export function LibraryEventEditor({event,teamId,savedCourses,onCancel,onSuccess,production=false}:{event:EventListRow&{libraryScorecard:CourseScorecard};teamId:string;savedCourses:TeamLibraryCourse[];onCancel:()=>void;onSuccess:(message:string)=>void;production?:boolean}){
 const [name,setName]=useState(event.name),[type,setType]=useState(event.event_type),[date,setDate]=useState(event.event_date);
 const [card,setCard]=useState<CourseScorecard>(),[choosing,setChoosing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError("");
  try{const r=await manageLibraryRecord({teamId,id:event.id,kind:"event",action:"update",patch:{name,eventType:type,eventDate:date},card});
   if(!r.success)throw Error(r.message);onSuccess(r.message);
  }catch(e){setError(e instanceof Error?e.message:"Unable to update event.");}finally{setBusy(false);}
 }
 return <div className="space-y-4 border-t border-slate-100 bg-slate-50/70 p-5">
  <p className="text-sm font-semibold">{production?"Edit saved library event":"Edit saved library event (local test)"}</p>
  <p className="text-xs text-slate-600">Once scores exist, only the name and event type can change. Date, course, rated tee and holes are locked. The database enforces this rule.</p>
  <HistoricalScorecard card={card??event.libraryScorecard}/>
  <div className="flex flex-wrap gap-2"><button type="button" className={secondaryButtonClassName} disabled={busy} onClick={()=>setChoosing(v=>!v)}>{choosing?"Close course search":"Choose a different scorecard (unscored events only)"}</button>
  {card?<button type="button" className={secondaryButtonClassName} onClick={()=>setCard(undefined)}>Restore original scorecard</button>:null}</div>
  {choosing?<CourseLibraryBrowser fixtureMode={!production} storageMode productionMode={production} savedCourses={savedCourses} onUseScorecard={next=>{setCard(next);setChoosing(false);}}/>:null}
  <form className="space-y-3" onSubmit={save}>
    {error?<Message type="error">{error}</Message>:null}
    <div className="grid gap-3 md:grid-cols-3">
      <label className="space-y-1"><span className="text-sm font-semibold">Event name</span><input className={inputClassName} required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="space-y-1"><span className="text-sm font-semibold">Event type</span><select className={inputClassName} value={type} onChange={e=>setType(e.target.value as EventListRow["event_type"])}>{["practice","match","invitational","qualifier","tournament"].map(t=><option key={t} value={t}>{t}</option>)}</select></label>
      <label className="space-y-1"><span className="text-sm font-semibold">Event date</span><input className={inputClassName} type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" className={secondaryButtonClassName} disabled={busy} onClick={onCancel}>Cancel</button><button type="submit" className={primaryButtonClassName} disabled={busy}>{busy?"Saving...":production?"Save Library Event Changes":"Save Library Event Changes (Local Test)"}</button></div>
  </form>
 </div>;
}
