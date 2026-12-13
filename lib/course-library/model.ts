// Provider-neutral reference data. No team, player, or credential fields belong here.
export type RatingCategory = "male" | "female";
export type HoleSelection = "front_9" | "back_9" | "full_18";
export type CourseLocation = { address: string | null; city: string | null; state: string | null; country: string | null };
export type CourseSummary = {
  provider: "golfcourseapi" | "fixture";
  providerCourseId: string;
  clubName: string;
  courseName: string;
  location: CourseLocation;
  teeCounts: Record<RatingCategory, number>;
};
export type Hole = { holeNumber: number; par: number; yardage: number | null; handicap: number | null };
export type Rating = { courseRating: number | null; slopeRating: number | null; bogeyRating: number | null };
export type Tee = {
  // Key is unique within this response, not a permanent external tee ID.
  key: string;
  name: string;
  category: RatingCategory;
  holes: Hole[];
  ratings: { full: Rating; front: Rating; back: Rating };
  issues: string[];
};
export type CourseDetail = CourseSummary & { tees: Tee[]; versionId?: string };

type Obj = Record<string, unknown>;
const object = (v: unknown): Obj | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
const label = (v: unknown, max = 250): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const numberIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
const integerIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

export function isProviderCourseId(v: unknown): v is string {
  return typeof v === "string" && /^[a-zA-Z0-9]{8}$/.test(v);
}
export function cleanSearch(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const q = v.trim().replace(/\s+/g, " ");
  return q.length >= 3 && q.length <= 80 && !/[\u0000-\u001f\u007f]/.test(q) ? q : null;
}
export function compactSearch(query: string): string | null {
  const candidate = query.replace(/\s+/g, "");
  return candidate !== query && cleanSearch(candidate) ? candidate : null;
}
function normalizeSummary(value: unknown): CourseSummary | null {
  const row = object(value);
  if (!row || !isProviderCourseId(row.id)) return null;
  const courseName = label(row.course_name) ?? label(row.club_name);
  if (!courseName) return null;
  const loc = object(row.location) ?? {};
  const tees = object(row.tees) ?? {};
  return {
    provider: "golfcourseapi",
    providerCourseId: row.id,
    clubName: label(row.club_name) ?? courseName,
    courseName,
    location: { address: label(loc.address, 400), city: label(loc.city), state: label(loc.state), country: label(loc.country) },
    teeCounts: { male: integerIn(tees.male, 0, 100) ?? 0, female: integerIn(tees.female, 0, 100) ?? 0 }
  };
}
export function normalizeSearch(value: unknown): CourseSummary[] {
  const rows = object(value)?.courses;
  if (!Array.isArray(rows)) throw new Error("Invalid course search response.");
  const unique = new Map<string, CourseSummary>();
  for (const item of rows.slice(0, 25)) {
    const row = normalizeSummary(item);
    if (row && !unique.has(row.providerCourseId)) unique.set(row.providerCourseId, row);
  }
  if (rows.length && unique.size === 0) throw new Error("No valid course records in provider response.");
  return [...unique.values()];
}
function ratings(row: Obj, prefix = ""): Rating {
  return {
    courseRating: numberIn(row[prefix + "course_rating"], 1, 120),
    slopeRating: integerIn(row[prefix + "slope_rating"], 55, 155),
    bogeyRating: numberIn(row[prefix + "bogey_rating"], 1, 200)
  };
}
function normalizeTee(value: unknown, category: RatingCategory, index: number): Tee | null {
  const row = object(value);
  const name = row && label(row.tee_name);
  if (!row || !name) return null;
  const issues: string[] = [];
  const rawHoles = Array.isArray(row.holes) ? row.holes : [];
  const holes: Hole[] = [];
  const declaredCount = integerIn(row.number_of_holes, 9, 18);
  if (rawHoles.length !== 9 && rawHoles.length !== 18) issues.push("Expected 9 or 18 holes.");
  if (row.number_of_holes != null && declaredCount !== rawHoles.length) issues.push("Reported hole count does not match the scorecard.");
  rawHoles.slice(0, 18).forEach((value, i) => {
    const h = object(value);
    const par = integerIn(h?.par, 3, 6);
    if (par === null) { issues.push("Missing or invalid par for hole " + (i + 1) + "."); return; }
    // The REST API returns holes in playing order, without explicit hole numbers.
    const yardage = integerIn(h?.yardage, 1, 1500);
    const handicap = integerIn(h?.handicap, 1, 18);
    holes.push({ holeNumber: i + 1, par, yardage, handicap });
  });
  if (holes.length !== rawHoles.length) issues.push("Incomplete hole layout.");
  const par = holes.reduce((sum, h) => sum + h.par, 0);
  const yards = holes.reduce((sum, h) => sum + (h.yardage ?? 0), 0);
  if (row.par_total != null && integerIn(row.par_total, 27, 108) !== par) issues.push("Reported par does not match hole totals.");
  if (row.total_yards != null && holes.every(h => h.yardage !== null) && integerIn(row.total_yards, 1, 27000) !== yards) issues.push("Reported yardage does not match hole totals.");
  return { key: category + ":" + index, name, category, holes, ratings: { full: ratings(row), front: ratings(row, "front_"), back: ratings(row, "back_") }, issues };
}
export function normalizeCourse(value: unknown, expectedId: string): CourseDetail {
  const raw = object(object(value)?.course);
  const summary = normalizeSummary(raw);
  if (!raw || !summary || summary.providerCourseId !== expectedId) throw new Error("Invalid or mismatched course detail response.");
  const groups = object(raw.tees);
  if (!groups) throw new Error("Course tee data is missing.");
  const tees: Tee[] = [];
  for (const category of ["male", "female"] as const) {
    const group = groups[category];
    if (!Array.isArray(group)) continue;
    for (const [index, value] of group.slice(0, 100).entries()) {
      const tee = normalizeTee(value, category, index);
      if (tee) tees.push(tee);
    }
  }
  return { ...summary, tees, teeCounts: { male: tees.filter(t => t.category === "male").length, female: tees.filter(t => t.category === "female").length } };
}
export function allowedSelections(tee: Tee): HoleSelection[] {
  if (tee.issues.length) return [];
  if (tee.holes.length === 9 && tee.holes.every((h, i) => h.holeNumber === i + 1)) return ["front_9"];
  return tee.holes.length === 18 && tee.holes.every((h, i) => h.holeNumber === i + 1) ? ["front_9", "back_9", "full_18"] : [];
}
export function selectScorecard(course: CourseDetail, teeKey: string, selection: HoleSelection) {
  const tee = course.tees.find(t => t.key === teeKey);
  if (!tee || !allowedSelections(tee).includes(selection)) return null;
  const holes = (selection === "full_18" ? tee.holes : selection === "front_9" ? tee.holes.slice(0, 9) : tee.holes.slice(9, 18)).map(h => ({ ...h }));
  // A nine-hole tee may have a full-layout rating as well as the front rating.
  // Do not substitute an 18-hole rating when a nine-hole rating is absent.
  const rating = selection === "full_18" ? tee.ratings.full : selection === "back_9" ? tee.ratings.back : tee.ratings.front;
  const useNineFull = tee.holes.length === 9 && selection === "front_9";
  return {
    provider: course.provider, providerCourseId: course.providerCourseId,
    courseName: course.courseName, clubName: course.clubName, location: { ...course.location },
    teeName: tee.name, teeKey: tee.key, versionId: course.versionId ?? null, category: tee.category, selection, holes,
    par: holes.reduce((sum, h) => sum + h.par, 0),
    yardage: holes.every(h => h.yardage !== null) ? holes.reduce((sum, h) => sum + (h.yardage ?? 0), 0) : null,
    rating: {
      courseRating: rating.courseRating ?? (useNineFull ? tee.ratings.full.courseRating : null),
      slopeRating: rating.slopeRating ?? (useNineFull ? tee.ratings.full.slopeRating : null),
      bogeyRating: rating.bogeyRating ?? (useNineFull ? tee.ratings.full.bogeyRating : null)
    }
  };
}

export type CourseScorecard = NonNullable<ReturnType<typeof selectScorecard>>;
