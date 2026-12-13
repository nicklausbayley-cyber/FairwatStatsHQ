import { cleanSearch, normalizeCourse, type CourseDetail, type CourseSummary } from "./model";
import { CourseProviderError, type ProviderRequest } from "./provider";

// Entirely invented reference data. Never call the network or store these as real courses.
function makeTee(name: string, count: 9 | 18, offset: number, rating: number, slope: number) {
  const holes = Array.from({ length: count }, (_, i) => ({
    par: i % 9 === 2 ? 3 : i % 9 === 6 ? 5 : 4,
    yardage: (i % 9 === 2 ? 145 : i % 9 === 6 ? 490 : 335) + offset + i,
    handicap: i + 1
  }));
  return {
    tee_name: name, number_of_holes: count,
    par_total: holes.reduce((s,h) => s + h.par, 0),
    total_yards: holes.reduce((s,h) => s + h.yardage, 0),
    course_rating: rating, slope_rating: slope,
    front_course_rating: count === 18 ? Math.round(rating * 5) / 10 : rating,
    front_slope_rating: slope,
    ...(count === 18 ? { back_course_rating: Math.round((rating - Math.round(rating * 5) / 10) * 10) / 10, back_slope_rating: slope + 1 } : {}),
    holes
  };
}
function fixture(id: string, courseName: string, city: string, count: 9 | 18): CourseDetail {
  const raw = { course: {
    id, club_name: "Fairway Demo Golf Club (fictional)", course_name: courseName,
    location: { city, state: "IN", country: "United States" },
    tees: {
      male: [makeTee("Blue", count, 30, count === 18 ? 71.6 : 35.8, 129),
        makeTee("White", count, 0, count === 18 ? 68.8 : 34.4, 118)],
      female: [makeTee("White", count, 0, count === 18 ? 74.2 : 37.1, 131),
        makeTee("Gold", count, -30, count === 18 ? 70.2 : 35.1, 119)]
    }
  } };
  return { ...normalizeCourse(raw, id), provider: "fixture" };
}
const courses = [
  fixture("demo0018", "Fairway Demo Championship (fictional)", "Example City", 18),
  fixture("demo0009", "Fairway Demo Short Course (fictional)", "Example City", 9),
  fixture("demo0019", "Fairway Demo Championship (fictional)", "Other City", 18)
];

export function fixtureLookup(request: ProviderRequest) {
  if (request.type === "search") {
    const query = cleanSearch(request.query);
    if (!query) throw new CourseProviderError(400, "Enter a valid course name.");
    const q = query.toLowerCase().replace(/\s/g, "");
    const matches: CourseSummary[] = courses.filter(c =>
      [c.courseName,c.clubName,c.location.city].some(s => s?.toLowerCase().replace(/\s/g, "").includes(q))
    ).map(({tees: _tees, ...summary}) => ({ ...summary, location: {...summary.location}, teeCounts: {...summary.teeCounts} }));
    return { type: "search" as const, courses: matches };
  }
  const course = courses.find(c => c.providerCourseId === request.id);
  if (!course) throw new CourseProviderError(404, "Fictional course not found.");
  return { type: "detail" as const, course: structuredClone(course) };
}
