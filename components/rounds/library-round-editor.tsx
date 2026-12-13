"use client";
import {useState,useTransition,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {CourseScorecard} from "../../lib/course-library/model";
import type {DevelopmentHole} from "../../lib/offseason/model";
import {isMissDirection,type ShotKind} from "../../lib/rounds/shot-selection";
import {manageLibraryRecord} from "../../lib/course-library/management-client";
import {appPanelClassName,inputClassName,primaryButtonClassName,secondaryButtonClassName,dangerButtonClassName,Message} from "../ui/primitives";
type Editable=Omit<DevelopmentHole,"score"|"putts"|"penalty">&{score:string;putts:string;penalty:string};
const optional=(v:string)=>v.trim()===""?null:Number(v);
function shotValue(h:Editable,kind:ShotKind){const hit=kind==="fir"?h.fir:h.gir;return hit===null?"unknown":hit?"hit":(kind==="fir"?h.firMissDirection:h.girMissDirection)??"miss";}
function ShotField({h,kind,onChange}:{h:Editable;kind:ShotKind;onChange:(value:string)=>void}){
 if(kind==="fir"&&h.par===3)return <span className="text-slate-400">N/A</span>;
 return <select className={inputClassName} aria-label={"Hole "+h.holeNumber+" "+kind.toUpperCase()} value={shotValue(h,kind)} onChange={e=>onChange(e.target.value)}>
 <option value="unknown">Not recorded</option><option value="hit">Hit</option><option value="miss">Miss (no direction)</option><option value="left">Miss left</option><option value="right">Miss right</option>
 {kind==="gir"?<><option value="short">Miss short</option><option value="long">Miss long</option></>:null}
 </select>;
}
export function LibraryRoundEditor({id,teamId,kind,playerName,playedOn,card,entries,notes,returnPath,onDone,production=false}:{id:string;teamId:string;kind:"round"|"offseason";playerName:string;playedOn:string;card:CourseScorecard;entries:DevelopmentHole[];notes:string|null;returnPath?:string;onDone?:()=>void;production?:boolean}){
 const router=useRouter();
 const [refreshing,startRefresh]=useTransition();
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState<{type:"success"|"error";text:string}|null>(null);
 const initial=()=>entries.map(h=>({...h,score:String(h.score),putts:h.putts===null?"":String(h.putts),penalty:h.penalty===null?"":String(h.penalty)}));
 const [holes,setHoles]=useState<Editable[]>(initial),[note,setNote]=useState(notes??"");
 const ready=holes.length===card.holes.length&&holes.every((h,i)=>h.holeNumber===card.holes[i]?.holeNumber&&h.par===card.holes[i]?.par);
 function edit(i:number,change:Partial<Editable>){setHoles(v=>v.map((h,j)=>i===j?{...h,...change}:h));}
 function shot(i:number,kind:ShotKind,value:string){
  const hit=value==="unknown"?null:value==="hit";
  const direction=isMissDirection(kind,value)?value:null;
  edit(i,kind==="fir"?{fir:hit,firMissDirection:direction}:{gir:hit,girMissDirection:direction});
 }
 async function submit(action:"update"|"delete"){
  if(busy||refreshing)return;
  if(action==="delete"&&!window.confirm("Delete this "+card.holes.length+"-hole "+(kind==="offseason"?"off-season ":"")+"round for "+playerName+"? Only this round and its scores will be removed."))return;
  if(action==="update"&&!ready){setMessage({type:"error",text:"Saved hole layout is incomplete. Reload before correcting scores."});return;}
  setBusy(true);setMessage(null);
  try{
   const patch={notes:note.trim()||null,holeEntries:holes.map(h=>({...h,score:Number(h.score),putts:optional(h.putts),penalty:optional(h.penalty)}))};
   const r=await manageLibraryRecord({id,teamId,kind,action,patch:action==="update"?patch:undefined});
   if(!r.success)throw Error(r.message);
   setMessage({type:"success",text:r.message});setEditing(false);
   if(action==="delete"&&returnPath)router.push(returnPath);
   startRefresh(()=>router.refresh());onDone?.();
  }catch(e){setMessage({type:"error",text:e instanceof Error?e.message:"Unable to manage round."});}finally{setBusy(false);}
 }
 return <div className={appPanelClassName+" space-y-4 p-4"}>
  <h2 className="font-semibold">Manage saved {kind==="offseason"?"off-season":"library"} round{production?"":" (local test)"}</h2>
  <p className="text-sm text-slate-600">{playerName} · {playedOn} · {card.courseName} · {card.teeName}. Original player, date, course, tees and event/season association are locked.</p>
  {message?<Message type={message.type}>{message.text}</Message>:null}
  {!editing?<div className="flex flex-wrap gap-2"><button type="button" className={secondaryButtonClassName} disabled={busy||refreshing} onClick={()=>{setHoles(initial());setNote(notes??"");setMessage(null);setEditing(true);}}>Correct Library Scores</button><button type="button" className={dangerButtonClassName} disabled={busy||refreshing} onClick={()=>void submit("delete")}>Delete Library Round</button></div>:
  <form className="space-y-3" onSubmit={(e:FormEvent)=>{e.preventDefault();void submit("update");}}>
   <p className="text-sm font-semibold">Total: {holes.reduce((s,h)=>s+(Number(h.score)||0),0)} · Par {card.par}</p>
   <div className="overflow-x-auto"><table className="min-w-[720px] w-full text-sm"><caption className="sr-only">Correct saved library hole scores</caption>
   <thead><tr>{["Hole","Par","Score","Putts","FIR","GIR","Penalty"].map(t=><th key={t} scope="col" className="p-2 text-left">{t}</th>)}</tr></thead>
   <tbody>{holes.map((h,i)=><tr className="border-t" key={h.holeNumber}><td className="p-2">{h.holeNumber}</td><td className="p-2">{h.par}</td>
   {(["score","putts"] as const).map(k=><td className="p-2" key={k}><input className={inputClassName+" w-16"} type="number" aria-label={"Hole "+h.holeNumber+" "+k} min={k==="score"?1:0} max={99} required={k==="score"} value={h[k]} onChange={e=>edit(i,{[k]:e.target.value})}/></td>)}
   <td className="p-2"><ShotField h={h} kind="fir" onChange={v=>shot(i,"fir",v)}/></td><td className="p-2"><ShotField h={h} kind="gir" onChange={v=>shot(i,"gir",v)}/></td>
   <td className="p-2"><input className={inputClassName+" w-16"} type="number" min={0} max={99} aria-label={"Hole "+h.holeNumber+" penalty"} value={h.penalty} onChange={e=>edit(i,{penalty:e.target.value})}/></td></tr>)}</tbody>
   </table></div>
   <label className="block space-y-1"><span className="text-sm font-semibold">Notes</span><textarea className={inputClassName} maxLength={2000} rows={3} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div className="flex flex-wrap gap-2"><button type="button" className={secondaryButtonClassName} disabled={busy||refreshing} onClick={()=>setEditing(false)}>Cancel</button><button type="submit" className={primaryButtonClassName} disabled={busy||refreshing||!ready}>{busy?"Saving...":production?"Save Library Score Corrections":"Save Library Score Corrections (Local Test)"}</button></div>
  </form>}
 </div>;
}
