export type MissDirection = "left" | "right" | "short" | "long";
export type ShotKind = "fir" | "gir";
export type ShotSelection = "hit" | "miss" | MissDirection;
export const DIRECTION_SYMBOLS: Record<MissDirection, string> = { left: "←", right: "→", short: "↓", long: "↑" };
export const DIRECTION_LABELS: Record<MissDirection, string> = { left: "Left", right: "Right", short: "Short", long: "Long" };
export function isMissDirection(kind: ShotKind, value: unknown): value is MissDirection {
  return value === "left" || value === "right" || (kind === "gir" && (value === "short" || value === "long"));
}
export function shotSelection(hit: boolean | null, direction: MissDirection | null): ShotSelection {
  return hit ? "hit" : direction ?? "miss";
}
export function applyShotSelection<T extends { fir: boolean | null; gir: boolean; firMissDirection: MissDirection | null; girMissDirection: MissDirection | null }>(hole: T, kind: ShotKind, selection: unknown): T {
  const direction = isMissDirection(kind, selection) ? selection : null;
  return kind === "fir"
    ? { ...hole, fir: selection === "hit", firMissDirection: direction }
    : { ...hole, gir: selection === "hit", girMissDirection: direction };
}
type DirectionInput = { fir?: boolean | null; gir?: boolean | null; firMissDirection?: unknown; girMissDirection?: unknown };
export function validateMissDirections(hole: DirectionInput, par: number | undefined): string | null {
  if (hole.firMissDirection != null && (!isMissDirection("fir", hole.firMissDirection) || hole.fir !== false || par === 3)) return "FIR direction requires a missed fairway on a non-par-3 hole and must be left or right.";
  if (hole.girMissDirection != null && (!isMissDirection("gir", hole.girMissDirection) || hole.gir !== false)) return "GIR direction requires a missed green and must be left, right, short or long.";
  return null;
}
export function resolveMissDirection(kind: ShotKind, hit: boolean | null, supplied: MissDirection | null | undefined, previous: MissDirection | null = null): MissDirection | null {
  if (hit !== false) return null;
  const direction = supplied === undefined ? previous : supplied;
  return isMissDirection(kind, direction) ? direction : null;
}
