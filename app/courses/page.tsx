import {getTeamFavorites,teamFavoritesEnabled} from "../../lib/course-library/favorites-server";
import {TeamLibraryList} from "../../components/courses/team-library-list";
import { CourseDraftList } from "../../components/courses/course-draft-list";
import Link from "next/link";
import { courseLibraryEnabled, courseLibraryProductionEnabled } from "../../lib/course-library/server";
import {
  CourseManager,
  type CourseHole,
  type CourseSummary
} from "../../components/courses/course-manager";
import { EmptyState, PageHeader } from "../../components/ui/primitives";
import {
  requireTeamStaff,
  type CurrentTeamContext
} from "../../lib/auth/get-current-team";

export const dynamic = "force-dynamic";

type CourseRow = {
  id: string;
  name: string;
  location: string | null;
};

type CourseHoleRow = {
  course_id: string;
  hole_number: number;
  par: number;
  handicap: number | null;
  yardage: number | null;
};

type CoursesState =
  | {
      status: "ready";
      courses: CourseSummary[];
    }
  | {
      status: "empty";
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

async function getCoursesData(
  currentTeam: CurrentTeamContext
): Promise<CoursesState> {
  try {
    const { supabase, team } = currentTeam;

    const { data: coursesData, error: coursesError } = await supabase
      .from("courses")
      .select("id, name, location")
      .eq("team_id", team.id)
      .order("name", { ascending: true });

    if (coursesError) {
      return { status: "error", message: coursesError.message };
    }

    const courses = (coursesData ?? []) as CourseRow[];
    const courseIds = courses.map((course) => course.id);
    let courseHoles: CourseHoleRow[] = [];

    if (courseIds.length > 0) {
      const { data: holesData, error: holesError } = await supabase
        .from("course_holes")
        .select("course_id, hole_number, par, handicap, yardage")
        .in("course_id", courseIds)
        .order("hole_number", { ascending: true });

      if (holesError) {
        return { status: "error", message: holesError.message };
      }

      courseHoles = (holesData ?? []) as CourseHoleRow[];
    }

    const holesByCourse = new Map<string, CourseHole[]>();

    courseHoles.forEach((hole) => {
      const holes = holesByCourse.get(hole.course_id) ?? [];
      holes.push({
        holeNumber: hole.hole_number,
        par: hole.par,
        handicap: hole.handicap,
        yardage: hole.yardage
      });
      holesByCourse.set(hole.course_id, holes);
    });

    return {
      status: "ready",
      courses: courses.map((course) => ({
        id: course.id,
        name: course.name,
        location: course.location,
        holes: holesByCourse.get(course.id) ?? []
      }))
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to load course data."
    };
  }
}

export default async function CoursesPage() {
  const currentTeam = await requireTeamStaff();
  const coursesData = await getCoursesData(currentTeam);

  if (coursesData.status === "error") {
    return (
      <section className="space-y-6">
        <CoursesHeader />
        <EmptyState title="Courses unavailable" message={coursesData.message} />
      </section>
    );
  }

  if (coursesData.status === "empty") {
    return (
      <section className="space-y-6">
        <CoursesHeader />
        <EmptyState message={coursesData.message} />
      </section>
    );
  }

  const favorites=await getTeamFavorites(currentTeam);
  return (
    <section className="space-y-4">
      {courseLibraryEnabled(currentTeam.team.id) ? <Link href="/course-library" className="inline-flex rounded-md border border-green-700 bg-white px-4 py-2 text-sm font-semibold text-green-800 hover:bg-green-50">{courseLibraryProductionEnabled(currentTeam.team.id)?"Explore Universal Course Library":"Explore Universal Course Library (preview)"}</Link> : null}
      {courseLibraryEnabled(currentTeam.team.id) && !courseLibraryProductionEnabled(currentTeam.team.id) ? <CourseDraftList /> : null}
      {teamFavoritesEnabled(currentTeam.team.id)?<TeamLibraryList rows={favorites.rows} error={favorites.error} manualCourses={coursesData.courses.map(c=>({id:c.id,name:c.name}))} teamId={currentTeam.team.id}/>:null}
      <CourseManager courses={coursesData.courses} libraryEnabled={teamFavoritesEnabled(currentTeam.team.id)} />
    </section>
  );
}

function CoursesHeader() {
  return (
    <PageHeader
      eyebrow="Course Setup"
      title="Courses"
      description="Course setup will be available after team data is loaded."
    />
  );
}
