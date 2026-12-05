import assert from "node:assert/strict";
import { test } from "node:test";
import { applyShotSelection, resolveMissDirection, validateMissDirections, type MissDirection } from "../lib/rounds/shot-selection";
import { buildCoachInsights } from "../lib/insights/engine";
import { buildPlayerShotTendencies, directionPercent, directionalPracticeFocus } from "../lib/insights/shot-tendencies";
import type { InsightHoleRow, InsightRoundRow } from "../lib/insights/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlayerShotTendenciesPanel, ShotTendenciesPanel } from "../components/insights/shot-tendencies-panel";

const players = [{ id:"p1", first_name:"Test", last_name:"Player" },{id:"p2", first_name:"Second", last_name:"Player"}];
function round(id:string, patch:Partial<InsightRoundRow> = {}):InsightRoundRow {
  return { id, team_id:"test-team", season_id:"test-season", player_id:"p1", event_id:"match", played_on:"2026-05-01",
    created_at:"2026-05-01T18:00:00Z", holes:9, score:45, par:36, putts:18, fairways_hit:0, fairways_possible:7,
    greens_in_regulation:0, gir_possible:9, penalties:0, three_putts:0, ...patch };
}
function holeRows(id:string, direction:MissDirection = "short"):InsightHoleRow[] {
  return Array.from({length:9}, (_,i) => ({
    round_id:id, hole_number:i+1, par:i<2?3:4, score:5, putts:2, fir:i<2?null:false, gir:false,
    fir_miss_direction:i<2?null:"left", gir_miss_direction:i<6?direction:null, penalty:0
  }));
}
function report(rounds:InsightRoundRow[], holeRows:InsightHoleRow[], source:"all"|"competition"|"practice"="all") {
  return buildCoachInsights({rounds,holeRows,players,events:[{id:"match",event_type:"match"},{id:"practice",event_type:"practice"}],holes:"all",source});
}
test("scorecard changes clear stale directions and retain hit semantics",()=>{
  const hole = {fir:false as boolean|null,gir:false,firMissDirection:null as MissDirection|null,girMissDirection:null as MissDirection|null};
  const missed = applyShotSelection(hole,"gir","short");
  assert.equal(missed.gir,false);
  assert.equal(missed.girMissDirection,"short");
  const hit = applyShotSelection(missed,"gir","hit");
  assert.equal(hit.gir,true);
  assert.equal(hit.girMissDirection,null);
  assert.equal(applyShotSelection(missed,"gir","miss").girMissDirection,null);
  assert.equal(applyShotSelection(hole,"fir","long").firMissDirection,null);
  assert.equal(resolveMissDirection("gir",false,undefined,"left"),"left");
  assert.equal(resolveMissDirection("gir",false,null,"left"),null);
  assert.equal(resolveMissDirection("gir",true,undefined,"left"),null);
});
test("API validation rejects direction on a hit, invalid direction and par-3 FIR",()=>{
  assert.ok(validateMissDirections({fir:false,firMissDirection:"right"},3));
  assert.ok(validateMissDirections({fir:false,firMissDirection:"short"},4));
  assert.ok(validateMissDirections({gir:true,girMissDirection:"left"},4));
  assert.ok(validateMissDirections({gir:false,girMissDirection:"invalid"},4));
  assert.equal(validateMissDirections({fir:false,firMissDirection:"left",gir:false,girMissDirection:"short"},4),null);
  assert.equal(validateMissDirections({fir:false,gir:false},4),null);
});
test("direction shares and coverage use correct denominators; par-3 FIR excluded",()=>{
  const r=report([round("one")],holeRows("one"));
  const {fir,gir}=r.shotTendencies.team;
  assert.equal(fir.eligible,7);
  assert.equal(fir.recorded,7);
  assert.equal(gir.missed,9);
  assert.equal(gir.recorded,6);
  assert.equal(gir.coverage,6/9);
  assert.equal(directionPercent(gir,"short"),100);
  assert.equal(directionPercent(gir,"right"),0);
  assert.equal(r.shotTendencies.players[0].stats.gir.counts.short,6);
  assert.match(directionalPracticeFocus(gir)??"",/carry distances/);
  assert.ok(r.practicePriorities.some(p=>p.category==="approach" && /Directional observation/.test(p.reason)));
  assert.ok(r.practicePriorities.some(p=>p.category==="tee_shots"));
  assert.match(renderToStaticMarkup(createElement(ShotTendenciesPanel,{tendencies:r.shotTendencies})),/Shot Tendencies/);
});
test("historical summary misses contribute coverage without invented directions",()=>{
  const r=report([round("one"),round("old",{event_id:null,played_on:"2026-04-01"})],holeRows("one"));
  const gir=r.shotTendencies.team.gir;
  assert.equal(gir.missed,18);
  assert.equal(gir.recorded,6);
  assert.equal(gir.coverage,1/3);
  assert.equal(directionalPracticeFocus(gir),null);
  const old=report([round("old")],[]).shotTendencies.team.gir;
  assert.equal(old.recorded,0);
  assert.equal(directionPercent(old,"short"),null);
});
test("only latest valid outing and requested source counted; distinct players retained",()=>{
  const rows=[round("one"),round("correction",{created_at:"2026-05-01T19:00:00Z"}),round("practice",{event_id:"practice",player_id:"p2"}),round("invalid",{played_on:"2026-05-02"})];
  const holes=[...holeRows("one"),...holeRows("correction","right"),...holeRows("practice","long"),...holeRows("invalid").slice(0,8)];
  const match=report(rows,holes,"competition").shotTendencies;
  assert.equal(match.team.gir.recorded,6);
  assert.equal(match.team.gir.counts.right,6);
  assert.equal(match.team.gir.counts.short,0);
  assert.equal(match.players.length,1);
  const all=report(rows,holes).shotTendencies;
  assert.equal(all.team.gir.recorded,12);
  assert.equal(all.team.gir.dominant,null);
  assert.equal(directionalPracticeFocus(all.team.gir),null);
  assert.equal(all.players.length,2);
});
test("low sample and hit/unknown directions cannot create false practice suggestions",()=>{
  const holes=holeRows("one").map((h,i)=>({...h,gir:i===0?true:h.gir,gir_miss_direction:i<3?"short" as const:null}));
  const gir=report([round("one")],holes).shotTendencies.team.gir;
  assert.equal(gir.recorded,2);
  assert.equal(gir.hits,1);
  assert.equal(directionalPracticeFocus(gir),null);
});

test("individual profile uses only the selected player's valid latest round and renders no team/peer breakdown",()=>{
  const rows=[round("old"),round("latest",{created_at:"2026-05-01T20:00:00Z"}),round("other",{player_id:"p2"}),round("other-team",{team_id:"different-team"}),round("incomplete",{played_on:"2026-05-02"})];
  const holes=[...holeRows("old","short"),...holeRows("latest","right"),...holeRows("other","long"),...holeRows("other-team","left"),...holeRows("incomplete").slice(0,8)];
  const stats=buildPlayerShotTendencies("test-team",players[0],rows,holes);
  assert.equal(stats.fir.recorded,7);
  assert.equal(stats.gir.recorded,6);
  assert.equal(stats.gir.counts.right,6);
  assert.equal(stats.gir.counts.short,0);
  assert.equal(stats.gir.counts.long,0);
  const html=renderToStaticMarkup(createElement(PlayerShotTendenciesPanel,{stats,seasonName:"Test Season"}));
  assert.match(html,/Shot Tendencies/);
  assert.match(html,/This player only/);
  assert.match(html,/Test Season/);
  assert.match(html,/Right: 6 recorded misses/);
  assert.doesNotMatch(html,/Individual player tendencies|Second Player/);
});
test("individual profile with no completed data shows a truthful empty state",()=>{
  const stats=buildPlayerShotTendencies("test-team",players[0],[round("other",{player_id:"p2"})],holeRows("other"));
  assert.equal(stats.gir.recorded,0);
  assert.equal(stats.fir.eligible,0);
  const html=renderToStaticMarkup(createElement(PlayerShotTendenciesPanel,{stats,seasonName:null}));
  assert.match(html,/No miss directions recorded yet/);
  assert.match(html,/All seasons/);
  assert.doesNotMatch(html,/Suggested practice focus/);
});
