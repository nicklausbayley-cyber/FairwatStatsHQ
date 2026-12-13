"use client";
import Link from "next/link";
import {LibraryRoundEditor} from "../rounds/library-round-editor";
import {HistoricalScorecard} from "../courses/historical-scorecard";
import {useMemo,useState} from "react";
import {developmentSummary,type DevelopmentRecord} from "../../lib/offseason/model";
import {useOffseasonDrafts} from "./draft-context";
import {EmptyState,appPanelClassName,inputClassName,secondaryButtonClassName} from "../ui/primitives";

export function DevelopmentOverview({records,localStorageEnabled,loadError,managementTeamId,production=false}:{records:DevelopmentRecord[];localStorageEnabled:boolean;loadError?:string;managementTeamId?:string;production?:boolean}){
  const drafts=useOffseasonDrafts();
  const [managedId,setManagedId]=useState<string|null>(null);
  const [format,setFormat]=useState("all"),[player,setPlayer]=useState("all"),[since,setSince]=useState(""),[until,setUntil]=useState("");
  const all=useMemo(()=>[...records,...(drafts?.rows??[])].sort((a,b)=>b.playedOn.localeCompare(a.playedOn)),[records,drafts?.rows]);
  const players=Array.from(new Map(all.map(r=>[r.playerId,r.playerName])).entries()).sort((a,b)=>a[1].localeCompare(b[1]));
  const rows=all.filter(r=>(format==="all"||String(r.holes)===format)&&(player==="all"||r.playerId===player)&&(!since||r.playedOn>=since)&&(!until||r.playedOn<=until));
  const managed=records.find(r=>r.id===managedId);
  const summary=developmentSummary(rows);
  const show=(n:number|null,suffix="")=>n===null?"—":n.toFixed(1)+suffix;
  return <div className="space-y-5">
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      {localStorageEnabled?production?"These development rounds are separate from official season scores.":"Disposable database test: these rounds are separate from official scores.":"Development preview: validated rounds are held in this browser session only. They clear on reload, sign-out or team change and are not visible to other accounts."}
    </div>
    {loadError?<p role="alert" className="text-sm text-red-700">{loadError}</p>:null}
    <div className={appPanelClassName+" grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"}>
      <label className="space-y-1"><span className="text-sm font-semibold">Player</span><select aria-label="Filter player" className={inputClassName} value={player} onChange={e=>setPlayer(e.target.value)}><option value="all">All available players</option>{players.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label className="space-y-1"><span className="text-sm font-semibold">Round length</span><select aria-label="Round length" className={inputClassName} value={format} onChange={e=>setFormat(e.target.value)}><option value="all">All formats</option><option value="9">9 holes</option><option value="18">18 holes</option></select></label>
      <label className="space-y-1"><span className="text-sm font-semibold">From</span><input aria-label="From date" className={inputClassName} type="date" value={since} onChange={e=>setSince(e.target.value)}/></label>
      <label className="space-y-1"><span className="text-sm font-semibold">Through</span><input aria-label="Through date" className={inputClassName} type="date" value={until} onChange={e=>setUntil(e.target.value)}/></label>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {[["Development rounds",String(summary.rounds)],["9-hole avg",show(summary.nine.average)+" ("+summary.nine.count+")"],["18-hole avg",show(summary.eighteen.average)+" ("+summary.eighteen.count+")"],["Fairways hit",show(summary.fir,"%")],["Greens in regulation",show(summary.gir,"%")]].map(([label,value])=><div className={appPanelClassName+" p-4"} key={label}><p className="text-xs font-semibold text-slate-600">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>)}
    </div>
    <p className="text-xs text-slate-500">9- and 18-hole scoring averages are calculated separately. Percentages use recorded opportunities only. No lineup ranking or participation requirement.</p>
    {rows.length?<div className={appPanelClassName+" overflow-x-auto p-4"}>
      <table className="w-full text-left text-sm"><caption className="sr-only">Off-season development rounds</caption>
        <thead><tr>{["Player","Played","Course / tees","Holes","Score","To par","Record"].map(h=><th key={h} scope="col" className="px-2 py-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.id} className="border-t border-slate-100"><td className="px-2 py-2 font-semibold">{r.playerName}</td><td className="px-2 py-2">{r.playedOn}</td><td className="px-2 py-2">{r.course.name??"Manual summary"}{r.course.scorecard?<span className="block text-xs text-slate-500">{r.course.scorecard.teeName} · {r.course.scorecard.category==="male"?"Men's":"Women's"} · {r.course.scorecard.selection.replace("_"," ")}</span>:null}</td><td className="px-2 py-2">{r.holes}</td><td className="px-2 py-2">{r.score}</td><td className="px-2 py-2">{r.par===null?"—":r.score===r.par?"E":r.score>r.par?"+"+(r.score-r.par):r.score-r.par}</td><td className="px-2 py-2">{r.temporary?"Session draft":production?"Saved":"Local test"}{managementTeamId&&!r.temporary&&r.course.scorecard?<button type="button" className={secondaryButtonClassName+" ml-2"} onClick={()=>setManagedId(r.id)}>Manage</button>:null}</td></tr>)}</tbody>
      </table>
    </div>:<EmptyState message="No off-season rounds match these filters. Validate an off-season round in Enter Score to try this view."/>}
    {managed?.course.scorecard&&managementTeamId?<div className="space-y-3"><HistoricalScorecard card={managed.course.scorecard}/><LibraryRoundEditor production={production} key={managed.id} id={managed.id} teamId={managementTeamId} kind="offseason" playerName={managed.playerName} playedOn={managed.playedOn} card={managed.course.scorecard} entries={managed.holeEntries} notes={managed.notes} onDone={()=>setManagedId(null)}/></div>:null}
    <Link href="/enter-score" className={secondaryButtonClassName}>Enter another round</Link>
  </div>;
}
