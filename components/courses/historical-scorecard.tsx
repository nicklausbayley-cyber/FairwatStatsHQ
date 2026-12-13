import type {CourseScorecard} from "../../lib/course-library/model";
import {eventHoleSelectionLabel} from "../../lib/events/hole-selection";
import {appPanelClassName} from "../ui/primitives";
export function HistoricalScorecard({card}:{card:CourseScorecard}){
  return <details className={appPanelClassName+" p-4 print:break-inside-avoid"}>
    <summary className="cursor-pointer font-semibold">Saved rated scorecard — {card.courseName}</summary>
    <p className="mt-2 text-sm">{card.teeName} · {card.category==="male"?"Men's":"Women's"} ratings · {eventHoleSelectionLabel(card.selection)} · {card.holes.length} holes</p>
    <p className="text-sm text-slate-600">Par {card.par} · {card.yardage??"—"} yds · Rating {card.rating.courseRating??"—"} / Slope {card.rating.slopeRating??"—"}</p>
    <p className="mt-1 text-xs text-slate-500">Original saved reference, not the latest provider scorecard. No provider request.</p>
    <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Historical rated scorecard</caption>
      <thead><tr>{["Hole","Par","Yards","Handicap"].map(h=><th scope="col" key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{card.holes.map(h=><tr key={h.holeNumber} className="border-t"><td className="p-2">{h.holeNumber}</td><td className="p-2">{h.par}</td><td className="p-2">{h.yardage??"—"}</td><td className="p-2">{h.handicap??"—"}</td></tr>)}</tbody>
    </table></div>
  </details>;
}
