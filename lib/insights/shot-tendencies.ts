import { DIRECTION_LABELS, isMissDirection, type MissDirection, type ShotKind } from "../rounds/shot-selection";
import type { InsightHoleRow, InsightPlayer, InsightRoundRow, NormalizedRound, PracticePriority } from "./types";
import { groupOutings, normalizeRounds } from "./aggregate";

export const DIRECTIONS: Record<ShotKind, MissDirection[]> = {
  fir: ["left", "right"], gir: ["short", "long", "left", "right"]
};
export type DirectionBreakdown = {
  kind: ShotKind;
  eligible: number;
  hits: number;
  missed: number;
  recorded: number;
  coverage: number | null;
  counts: Record<MissDirection, number>;
  dominant: MissDirection | null;
};
export type ShotTendencyPair = { fir: DirectionBreakdown; gir: DirectionBreakdown };
export type ShotTendencies = {
  team: ShotTendencyPair;
  players: Array<{ playerId: string; playerName: string; stats: ShotTendencyPair }>;
};

function empty(kind: ShotKind): DirectionBreakdown {
  return { kind, eligible: 0, hits: 0, missed: 0, recorded: 0, coverage: null,
    counts: { left: 0, right: 0, short: 0, long: 0 }, dominant: null };
}
function emptyPair(): ShotTendencyPair { return { fir: empty("fir"), gir: empty("gir") }; }
function finalize(stats: DirectionBreakdown) {
  stats.coverage = stats.missed > 0 ? stats.recorded / stats.missed : null;
  const ranked = [...DIRECTIONS[stats.kind]].sort((a,b) => stats.counts[b] - stats.counts[a]);
  const first = ranked[0];
  stats.dominant = stats.recorded > 0 && stats.counts[first] > stats.counts[ranked[1]] ? first : null;
}

/** Input rounds must already be normalized, filtered, and deduplicated per player/outing.
 * Summary-only rounds contribute valid FIR/GIR misses to coverage, never invented directions.
 */
export function buildShotTendencies(rounds: NormalizedRound[], holes: InsightHoleRow[], players: InsightPlayer[]): ShotTendencies {
  const team = emptyPair();
  const byPlayer = new Map<string, ShotTendencyPair>();
  const holesByRound = new Map<string, InsightHoleRow[]>();
  const roundIds = new Set(rounds.map(round => round.id));
  for (const hole of holes) {
    if (!roundIds.has(hole.round_id)) continue;
    const list = holesByRound.get(hole.round_id) ?? [];
    list.push(hole);
    holesByRound.set(hole.round_id, list);
  }
  for (const round of rounds) {
    const player = byPlayer.get(round.playerId) ?? emptyPair();
    byPlayer.set(round.playerId, player);
    for (const kind of ["fir", "gir"] as const) {
      const totals = round[kind];
      if (!totals) continue;
      for (const stats of [team[kind], player[kind]]) {
        stats.eligible += totals.possible;
        stats.hits += totals.hit;
        stats.missed += totals.possible - totals.hit;
      }
      for (const hole of holesByRound.get(round.id) ?? []) {
        if (kind === "fir" && hole.par === 3) continue;
        if (hole[kind] !== false) continue;
        const direction = kind === "fir" ? hole.fir_miss_direction : hole.gir_miss_direction;
        if (!isMissDirection(kind, direction)) continue;
        for (const stats of [team[kind], player[kind]]) {
          stats.counts[direction]++;
          stats.recorded++;
        }
      }
    }
  }
  const names = new Map(players.map(player => [player.id, player.first_name + " " + player.last_name]));
  for (const stats of [team, ...byPlayer.values()]) {
    finalize(stats.fir);
    finalize(stats.gir);
  }
  return {
    team,
    players: [...byPlayer].map(([playerId, stats]) => ({
      playerId, playerName: names.get(playerId) ?? "Unknown player", stats
    })).sort((a,b) => a.playerName.localeCompare(b.playerName))
  };
}

/** Use the same complete-round and latest-submission rules as Coach Insights.
 * Filter before normalization so another player's or team's rounds cannot enter this profile. */
export function buildPlayerShotTendencies(teamId: string, player: InsightPlayer, rows: InsightRoundRow[], holes: InsightHoleRow[]): ShotTendencyPair {
  const ownRows = rows.filter(row => row.team_id === teamId && row.player_id === player.id);
  const ownIds = new Set(ownRows.map(row => row.id));
  const ownHoles = holes.filter(hole => ownIds.has(hole.round_id));
  const normalized = normalizeRounds(ownRows, ownHoles).rounds;
  const outings = groupOutings(normalized);
  return buildShotTendencies(outings.flatMap(outing => outing.rounds), ownHoles, [player]).team;
}

export function directionPercent(stats: DirectionBreakdown, direction: MissDirection): number | null {
  return stats.recorded === 0 ? null : stats.counts[direction] / stats.recorded * 100;
}

/** An early review suggestion is not a diagnosis or a statistically established trend. */
export function directionalPracticeFocus(stats: DirectionBreakdown): string | null {
  if (stats.recorded < 6 || (stats.coverage ?? 0) < 0.5 || !stats.dominant) return null;
  if (stats.counts[stats.dominant] / stats.recorded < 0.5) return null;
  if (stats.kind === "fir") return "Review tee-shot alignment, start line and driver dispersion with targeted accuracy drills.";
  if (stats.dominant === "short") return "Review club selection and carry distances; practice approach distance control and contact.";
  if (stats.dominant === "long") return "Review carry and rollout expectations; practice approach distance control.";
  return "Review approach alignment, target selection and shot dispersion with accuracy drills.";
}

export function directionalPriorities(stats: ShotTendencyPair): PracticePriority[] {
  return (["gir", "fir"] as const).flatMap(kind => {
    const data = stats[kind];
    const recommendation = directionalPracticeFocus(data);
    if (!recommendation || !data.dominant) return [];
    const direction = DIRECTION_LABELS[data.dominant].toLowerCase();
    return [{
      category: kind === "gir" ? "approach" as const : "tee_shots" as const,
      title: kind === "gir" ? "Approach play" : "Tee-shot accuracy",
      severity: 1,
      reason: `Directional observation: ${data.counts[data.dominant]} of ${data.recorded} recorded ${kind === "gir" ? "green" : "fairway"} misses were ${direction}; direction coverage ${Math.round((data.coverage ?? 0) * 100)}%. This is a practice review suggestion, not an established trend.`,
      recommendation, insightId: "direction:" + kind, scope: "team" as const
    }];
  });
}
