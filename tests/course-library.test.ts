import assert from "node:assert/strict";
import test from "node:test";
import { allowedSelections, cleanSearch, compactSearch, normalizeCourse, normalizeSearch, selectScorecard } from "../lib/course-library/model";
import { CourseProviderError, fetchCourseProvider } from "../lib/course-library/provider";

// Synthetic fixtures: no real provider data or API credentials committed.
const id = "a1b2c3d4";
const summary = { id, club_name: "Example Club", course_name: "Example Course", location: { city: "Example", state: "IN" } };
const holes = Array.from({ length: 18 }, (_, i) => ({ par: 4, yardage: 300 + i, handicap: i + 1 }));
const tee = { tee_name: "Blue", number_of_holes: 18, par_total: 72, total_yards: 5553, course_rating: 72.1, slope_rating: 130,
  front_course_rating: 36, front_slope_rating: 129, back_course_rating: 36.1, back_slope_rating: 131, holes };
const nine = { tee_name: "Red", number_of_holes: 9, par_total: 36, course_rating: 34, slope_rating: 112, holes: holes.slice(0, 9) };
const fixture = { course: { ...summary, tees: { male: [tee, nine], female: [{ ...tee, course_rating: 75, front_course_rating: 37.5, back_course_rating: 37.5 }] } } };

test("search validates names, handles spelling variants, and deduplicates only by ID", () => {
  assert.equal(cleanSearch("  Battle   Ground "), "Battle Ground");
  assert.equal(compactSearch("Battle Ground"), "BattleGround");
  assert.equal(compactSearch("Battleground"), null);
  assert.equal(cleanSearch("ab"), null);
  assert.equal(cleanSearch("a".repeat(81)), null);
  const rows = normalizeSearch({ courses: [{ ...summary, tees: { male: 2, female: 1 } }, summary, { ...summary, id: "x1y2z3w4" }] });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].teeCounts.male, 2);
  assert.equal(rows[0].location.country, null);
  assert.throws(() => normalizeSearch({ courses: [{ id: "invalid" }] }));
});
test("rated tees with matching names remain distinct; back-nine holes and ratings are preserved", () => {
  const course = normalizeCourse(fixture, id);
  assert.equal(course.tees.length, 3);
  assert.equal(course.teeCounts.female, 1);
  assert.deepEqual(allowedSelections(course.tees[0]), ["front_9","back_9","full_18"]);
  const back = selectScorecard(course, "male:0", "back_9")!;
  assert.equal(back.holes[0].holeNumber, 10);
  assert.equal(back.holes[8].holeNumber, 18);
  assert.equal(back.rating.courseRating, 36.1);
  assert.equal(back.rating.slopeRating, 131);
  assert.equal(back.yardage, 2817);
  assert.equal(back.par, 36);
  assert.equal(selectScorecard(course, "female:0", "full_18")!.rating.courseRating, 75);
  back.holes[0].par = 6;
  assert.equal(course.tees[0].holes[9].par, 4);
});
test("nine-hole courses expose only all nine and use their nine-hole rating", () => {
  const course = normalizeCourse(fixture, id);
  assert.deepEqual(allowedSelections(course.tees[1]), ["front_9"]);
  assert.equal(selectScorecard(course, "male:1", "back_9"), null);
  assert.equal(selectScorecard(course, "male:1", "front_9")!.rating.slopeRating, 112);
});
test("missing partial ratings are not guessed from full 18; invalid holes and totals are blocked", () => {
  const incomplete = { ...tee, front_course_rating: undefined, front_slope_rating: undefined };
  const bad = { ...tee, holes: holes.map((h,i) => i === 3 ? { ...h, par: null } : h) };
  const mismatched = { ...tee, total_yards: 1 };
  const course = normalizeCourse({ course: { ...summary, tees: { male: [incomplete, bad, mismatched] } } }, id);
  assert.equal(selectScorecard(course, "male:0", "front_9")!.rating.courseRating, null);
  assert.equal(selectScorecard(course, "male:0", "front_9")!.rating.slopeRating, null);
  assert.equal(selectScorecard(course, "male:1", "front_9"), null);
  assert.equal(selectScorecard(course, "male:2", "full_18"), null);
  assert.throws(() => normalizeCourse(fixture, "abcdefgh"));
});
test("provider request uses fixed host, encoded query and server credential without caching", async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.golfcourseapi.com");
    assert.equal(url.pathname, "/v1/search");
    assert.equal(url.searchParams.get("search_query"), "Example & Club");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Key test-only");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    return Response.json({ courses: [summary] });
  };
  const result = await fetchCourseProvider({ type: "search", query: "Example & Club" }, "test-only", fetcher);
  assert.equal(result.type, "search");
});
test("provider errors and unsafe IDs never expose raw provider responses or credentials", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; return new Response("private test-only", { status: 429 }); };
  await assert.rejects(fetchCourseProvider({ type: "detail", id: "../secret" }, "test-only", fetcher), (e: unknown) => e instanceof CourseProviderError && e.status === 400);
  assert.equal(calls, 0);
  await assert.rejects(fetchCourseProvider({ type: "detail", id }, "test-only", fetcher), (e: unknown) => e instanceof CourseProviderError && e.status === 429 && !e.message.includes("test-only"));
  assert.equal(calls, 1);
  const broken: typeof fetch = async () => new Response("not json", { status: 200 });
  await assert.rejects(fetchCourseProvider({ type: "detail", id }, "test-only", broken), (e: unknown) => e instanceof CourseProviderError && e.status === 502);
});
