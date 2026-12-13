import {getTeamFavorites,teamFavoritesEnabled} from "../../lib/course-library/favorites-server";
import Link from "next/link";
import { requireCurrentTeam, isTeamStaff } from "../../lib/auth/get-current-team";
import { courseLibraryEnabled, courseLibraryFixturesEnabled, courseLibraryStorageEnabled, courseLibraryProductionEnabled } from "../../lib/course-library/server";
import { CourseLibraryBrowser } from "../../components/courses/course-library-browser";
import { EmptyState, PageHeader, secondaryButtonClassName } from "../../components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function CourseLibraryPage() {
  const current = await requireCurrentTeam();
  const favorites=await getTeamFavorites(current);
  const production=courseLibraryProductionEnabled(current.team.id);
  const returnPath = isTeamStaff(current.role) ? "/courses" : "/enter-score";
  return (
    <section className="space-y-6">
      <PageHeader eyebrow="Course Setup" title="Universal Course Library"
        description={production?"Search the shared course library for courses and rated tees. New courses are retrieved on demand; existing references are reused. Save your frequently used courses for future rounds and events.":"Search for a course, select the rated tee and preview its scorecard. This development preview does not create or change team courses or rounds."}
        action={<Link className={secondaryButtonClassName} href={returnPath}>Back to {isTeamStaff(current.role) ? "Courses" : "Enter Score"}</Link>} />
      {favorites.error?<p role="alert" className="text-sm text-amber-800">{favorites.error}</p>:null}
      {courseLibraryEnabled(current.team.id) ? <CourseLibraryBrowser productionMode={production} fixtureMode={courseLibraryFixturesEnabled()} storageMode={courseLibraryStorageEnabled(current.team.id)} savedCourses={favorites.rows} favoriteTeamId={teamFavoritesEnabled(current.team.id)&&isTeamStaff(current.role)?current.team.id:undefined} /> :
        <EmptyState title="Course library unavailable" message="The course library is not enabled for this team or environment. Existing course setup and score entry remain available." />}
    </section>
  );
}
