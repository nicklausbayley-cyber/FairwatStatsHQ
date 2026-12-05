import { DIRECTIONS, directionPercent, directionalPracticeFocus, type DirectionBreakdown, type ShotTendencies, type ShotTendencyPair } from "../../lib/insights/shot-tendencies";
import { DIRECTION_LABELS, DIRECTION_SYMBOLS } from "../../lib/rounds/shot-selection";
import { cn, appPanelClassName } from "../ui/primitives";

function DirectionCard({ stats }: { stats: DirectionBreakdown }) {
  const recommendation = directionalPracticeFocus(stats);
  return <div className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="font-bold text-slate-950">{stats.kind === "fir" ? "Fairway tendencies" : "Green tendencies"}</h3>
        <p className="text-xs text-slate-500">{stats.kind.toUpperCase()} · {stats.eligible ? Math.round(stats.hits / stats.eligible * 100) + "%" : "No data"}</p>
      </div>
      <div className="text-right"><p className="text-lg font-bold text-green-900">{stats.recorded} / {stats.missed}</p><p className="text-xs text-slate-500">Miss directions recorded</p></div>
    </div>
    {stats.recorded === 0 ? <p className="mt-4 text-sm text-slate-600">No miss directions recorded yet. Record optional directions in the scorecard to see tendencies.</p> : <>
      <div className="mt-4 space-y-3">
        {DIRECTIONS[stats.kind].map(direction => {
          const percent = directionPercent(stats, direction) ?? 0;
          return <div key={direction} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">{DIRECTION_SYMBOLS[direction]} {DIRECTION_LABELS[direction]}</span>
            <div className="h-3 overflow-hidden rounded-full bg-slate-100" aria-label={DIRECTION_LABELS[direction] + ": " + stats.counts[direction] + " recorded misses"}>
              <div className={cn("h-full rounded-full", stats.dominant === direction ? "bg-green-800" : "bg-slate-400")} style={{width: percent + "%"}} />
            </div>
            <span className="text-right tabular-nums text-slate-700">{Math.round(percent)}% <span className="text-xs text-slate-500">({stats.counts[direction]})</span></span>
          </div>;
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">Direction coverage: {Math.round((stats.coverage ?? 0) * 100)}%. Distribution is based only on recorded directions.</p>
      {recommendation ? <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm leading-6 text-green-950"><strong>Suggested practice focus:</strong> {recommendation}</p>
        : <p className="mt-3 text-xs text-slate-500">Descriptive observations only. More consistent coverage or a clearer pattern is needed for a practice suggestion.</p>}
    </>}
  </div>;
}

function DirectionPair({ stats }: { stats: ShotTendencyPair }) {
  return <div className="grid gap-3 lg:grid-cols-2"><DirectionCard stats={stats.fir} /><DirectionCard stats={stats.gir} /></div>;
}

const practiceNote = "Practice suggestions require at least 6 recorded misses, at least 50% coverage, and a unique direction accounting for at least half of recorded misses. These are early review prompts, not swing diagnoses or established trends.";

export function PlayerShotTendenciesPanel({ stats, seasonName }: { stats: ShotTendencyPair; seasonName: string | null }) {
  return <section aria-label="Shot Tendencies" className={cn(appPanelClassName, "space-y-4 p-5 sm:p-6 print:break-inside-avoid")}>
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-green-800">Player development</p>
      <h2 className="mt-1 text-xl font-bold text-slate-950">Shot Tendencies</h2>
      <p className="mt-1 text-sm text-slate-600">This player only · All completed 9-hole and 18-hole rounds · {seasonName ?? "All seasons"}. Unspecified misses and summary-only rounds never count as a particular direction.</p>
    </div>
    <DirectionPair stats={stats} />
    <p className="text-xs leading-5 text-slate-500">{practiceNote}</p>
  </section>;
}

export function ShotTendenciesPanel({ tendencies, description = "Team and player miss directions for the selected rounds. Unspecified misses and summary-only rounds never count as a particular direction." }: { tendencies: ShotTendencies; description?: string }) {
  return <section aria-label="Shot Tendencies" className={cn(appPanelClassName, "space-y-4 p-5 sm:p-6 print:break-inside-avoid")}>
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-green-800">Player development</p>
      <h2 className="mt-1 text-xl font-bold text-slate-950">Shot Tendencies</h2>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
    </div>
    <DirectionPair stats={tendencies.team} />
    {tendencies.players.length > 0 ? <div className="space-y-2">
      <h3 className="font-bold text-slate-950">Individual player tendencies</h3>
      {tendencies.players.map(player => <details key={player.playerId} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          {player.playerName} <span className="ml-2 font-normal text-slate-500">FIR {player.stats.fir.recorded}/{player.stats.fir.missed} · GIR {player.stats.gir.recorded}/{player.stats.gir.missed}</span>
        </summary>
        <div className="mt-3 grid gap-3 lg:grid-cols-2"><DirectionCard stats={player.stats.fir} /><DirectionCard stats={player.stats.gir} /></div>
      </details>)}
    </div> : null}
    <p className="text-xs leading-5 text-slate-500">{practiceNote}</p>
  </section>;
}
