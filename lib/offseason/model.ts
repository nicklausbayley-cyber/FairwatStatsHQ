import type { CourseScorecard, Hole } from "../course-library/model";
import { validateMissDirections, type MissDirection } from "../rounds/shot-selection";

export type RoundClassification = "in_season" | "off_season";
export type DevelopmentCourse = {
  name: string | null; teamCourseId: string | null;
  scorecard: CourseScorecard | null; holes: Hole[];
};
export type DevelopmentHole = Hole & {
  score:number; putts:number|null; fir:boolean|null; gir:boolean|null;
  firMissDirection:MissDirection|null; girMissDirection:MissDirection|null; penalty:number|null;
};
export type DevelopmentRound = {
  classification:"off_season"; playerId:string; playedOn:string; holes:9|18; score:number; par:number|null;
  putts:number|null; fairwaysHit:number|null; fairwaysPossible:number|null;
  greensInRegulation:number|null; girPossible:number|null; penalties:number|null; threePutts:number|null;
  notes:string|null; course:DevelopmentCourse; holeEntries:DevelopmentHole[];
};
export type DevelopmentRecord = DevelopmentRound & {id:string;playerName:string;temporary?:boolean};
export const uuid = (v:unknown):v is string => typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function object(v:unknown):v is Record<string,unknown>{return Boolean(v&&typeof v==="object"&&!Array.isArray(v));}
function integer(v:unknown,min:number,max:number):v is number{return typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;}
function optional(v:unknown,min:number,max:number,label:string):number|null{
  if(v==null)return null;
  if(!integer(v,min,max))throw new Error(label+" is invalid.");
  return v;
}
function dateValid(v:unknown):v is string{
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const d=new Date(v+"T00:00:00Z");
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
export function normalizeDevelopmentRound(raw:unknown,course:DevelopmentCourse):DevelopmentRound {
  if(!object(raw)||raw.classification!=="off_season"||!uuid(raw.playerId)||!dateValid(raw.playedOn))throw Error("Choose a player, valid played date and off-season classification.");
  if(raw.eventId||raw.seasonId||raw.countsTowardLineup===true)throw Error("Off-season rounds cannot be attached to events, seasons or lineup rankings.");
  if(raw.notes!=null&&(typeof raw.notes!=="string"||raw.notes.length>2000))throw Error("Notes must be 2,000 characters or fewer.");
  if(raw.holes!==9&&raw.holes!==18)throw Error("Choose a nine- or eighteen-hole round.");
  const holes=raw.holes;
  let result:DevelopmentRound={
    classification:"off_season",playerId:raw.playerId,playedOn:raw.playedOn,holes,score:0,par:null,
    putts:null,fairwaysHit:null,fairwaysPossible:null,greensInRegulation:null,girPossible:null,penalties:null,threePutts:null,
    notes:typeof raw.notes==="string"?raw.notes.trim()||null:null,course:structuredClone(course),holeEntries:[]
  };
  const inputHoles=raw.holeEntries;
  if(inputHoles!=null&&!Array.isArray(inputHoles))throw Error("Invalid hole scores.");
  if(Array.isArray(inputHoles)&&inputHoles.length){
    const layout=course.scorecard?.holes??course.holes;
    if(layout.length!==holes||inputHoles.length!==holes)throw Error("The complete selected scorecard is required.");
    const start=layout[0]?.holeNumber;
    if((start!==1&&(start!==10||holes!==9))||layout.some((h,i)=>h.holeNumber!==start+i))throw Error("Invalid configured hole sequence.");
    const entries:DevelopmentHole[]=inputHoles.map((value,i)=>{
      const h=layout[i];
      if(!object(value)||value.holeNumber!==h.holeNumber||value.par!==h.par||!integer(h.par,3,6)||!integer(value.score,1,99))throw Error("Enter valid scores for the exact selected holes.");
      const putts=optional(value.putts,0,value.score,"Putts"),penalty=optional(value.penalty,0,value.score,"Penalty strokes");
      if((h.par===3&&value.fir!=null)||(h.par!==3&&value.fir!=null&&typeof value.fir!=="boolean")||(value.gir!=null&&typeof value.gir!=="boolean"))throw Error("Invalid fairway or green result.");
      const fir=h.par===3?null:typeof value.fir==="boolean"?value.fir:null;
      const gir=typeof value.gir==="boolean"?value.gir:null;
      const err=validateMissDirections({fir,gir,firMissDirection:value.firMissDirection,girMissDirection:value.girMissDirection},h.par);
      if(err)throw Error(err);
      return {...h,score:value.score,putts,penalty,fir,gir,
        firMissDirection:(value.firMissDirection??null) as MissDirection|null,girMissDirection:(value.girMissDirection??null) as MissDirection|null};
    });
    const sum=(key:"putts"|"penalty")=>entries.every(h=>h[key]!==null)?entries.reduce((s,h)=>s+(h[key]??0),0):null;
    const fairways=entries.filter(h=>h.par!==3&&h.fir!==null);
    const greens=entries.filter(h=>h.gir!==null);
    result={...result,score:entries.reduce((s,h)=>s+h.score,0),par:entries.reduce((s,h)=>s+h.par,0),
      putts:sum("putts"),penalties:sum("penalty"),threePutts:entries.every(h=>h.putts!==null)?entries.filter(h=>(h.putts??0)>=3).length:null,
      fairwaysHit:fairways.length?fairways.filter(h=>h.fir).length:null,fairwaysPossible:fairways.length||null,
      greensInRegulation:greens.length?greens.filter(h=>h.gir).length:null,girPossible:greens.length||null,holeEntries:entries};
  }else{
    if(course.scorecard)throw Error("Use hole-by-hole entry for the selected library scorecard.");
    if(!integer(raw.score,holes,holes*99))throw Error("Enter a valid total score.");
    result={...result,score:raw.score,par:optional(raw.par,holes*3,holes*6,"Par"),putts:optional(raw.putts,0,raw.score,"Putts"),
      penalties:optional(raw.penalties,0,raw.score,"Penalties"),threePutts:optional(raw.threePutts,0,holes,"Three-putts"),
      fairwaysHit:optional(raw.fairwaysHit,0,holes,"Fairways hit"),fairwaysPossible:optional(raw.fairwaysPossible,0,holes,"Fairways possible"),
      greensInRegulation:optional(raw.greensInRegulation,0,holes,"Greens in regulation"),girPossible:optional(raw.girPossible,0,holes,"GIR possible")};
    if(result.fairwaysHit!==null&&result.fairwaysPossible!==null&&result.fairwaysHit>result.fairwaysPossible)throw Error("Fairways hit cannot exceed fairways possible.");
    if(result.greensInRegulation!==null&&result.girPossible!==null&&result.greensInRegulation>result.girPossible)throw Error("Greens in regulation cannot exceed GIR possible.");
  }
  return result;
}
export function developmentSummary(rows:DevelopmentRound[]){
  const averages=(holes:9|18)=>{
    const group=rows.filter(r=>r.holes===holes);
    const knownPar=group.filter(r=>r.par!==null);
    return {count:group.length,average:group.length?group.reduce((s,r)=>s+r.score,0)/group.length:null,
      toPar:knownPar.length?knownPar.reduce((s,r)=>s+r.score-r.par!,0)/knownPar.length:null};
  };
  const percentage=(hit:"fairwaysHit"|"greensInRegulation",possible:"fairwaysPossible"|"girPossible")=>{
    const group=rows.filter(r=>r[hit]!==null&&r[possible]!==null&&r[possible]!>0);
    const denominator=group.reduce((s,r)=>s+r[possible]!,0);
    return denominator?100*group.reduce((s,r)=>s+r[hit]!,0)/denominator:null;
  };
  return {rounds:rows.length,nine:averages(9),eighteen:averages(18),fir:percentage("fairwaysHit","fairwaysPossible"),gir:percentage("greensInRegulation","girPossible")};
}
