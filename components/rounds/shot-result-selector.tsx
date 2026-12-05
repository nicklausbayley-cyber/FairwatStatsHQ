"use client";

import { useRef } from "react";
import { DIRECTION_LABELS, DIRECTION_SYMBOLS, isMissDirection, shotSelection, type MissDirection, type ShotKind, type ShotSelection } from "../../lib/rounds/shot-selection";
import { cn } from "../ui/primitives";

export function ShotResultSelector({ kind, hit, direction, onChange, ariaLabel }: {
  kind: ShotKind; hit: boolean | null; direction: MissDirection | null;
  onChange: (selection: ShotSelection) => void; ariaLabel: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const result = shotSelection(hit, direction);
  const options: MissDirection[] = kind === "fir" ? ["left", "right"] : ["long", "left", "right", "short"];
  function choose(value: ShotSelection) {
    onChange(value);
    dialog.current?.close();
  }
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={ariaLabel + ": " + (result === "hit" ? "hit" : result === "miss" ? "missed or not specified" : "missed " + result)}
      onClick={() => dialog.current?.showModal()}
      className={cn("mx-auto flex h-10 w-10 items-center justify-center rounded-md border text-lg font-bold transition focus:outline-none focus:ring-2 focus:ring-green-200 focus:ring-offset-1",
        hit ? "border-green-700 bg-green-800 text-white shadow-sm" : direction ? "border-red-300 bg-red-50 text-red-700" : "border-slate-300 bg-white text-slate-400 hover:border-green-400 hover:bg-green-50")}>
      {hit ? "✓" : direction ? DIRECTION_SYMBOLS[direction] : ""}
    </button>
    <dialog ref={dialog} aria-label={ariaLabel} className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-2xl border border-slate-200 bg-white p-5 text-left shadow-xl backdrop:bg-slate-900/50 sm:inset-0 sm:m-auto sm:w-[24rem] sm:rounded-2xl">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-bold text-slate-950">{ariaLabel}</h3>
        <button type="button" aria-label="Close selector" className="rounded-md p-2 text-slate-600" onClick={() => dialog.current?.close()}>✕</button>
      </div>
      <button type="button" aria-pressed={result === "hit"} onClick={() => choose("hit")} className="mt-3 w-full rounded-lg bg-green-800 px-4 py-3 text-sm font-bold text-white">✓ {kind === "fir" ? "Fairway hit" : "Green in regulation"}</button>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-600">Missed {kind === "fir" ? "fairway" : "green"} direction (optional)</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {options.filter(value => isMissDirection(kind, value)).map(value => <button key={value} type="button" aria-pressed={result === value} onClick={() => choose(value)}
          className={cn("min-h-12 rounded-lg border px-3 py-2 text-sm font-semibold", result === value ? "border-green-700 bg-green-50 text-green-900" : "border-slate-300 bg-white text-slate-800")}>
          <span aria-hidden="true" className="mr-2 text-xl">{DIRECTION_SYMBOLS[value]}</span>{DIRECTION_LABELS[value]}
        </button>)}
      </div>
      <button type="button" aria-pressed={result === "miss"} onClick={() => choose("miss")} className="mt-3 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">Missed — direction not recorded</button>
    </dialog>
  </>;
}
