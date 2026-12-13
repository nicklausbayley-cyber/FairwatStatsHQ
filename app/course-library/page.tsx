import Link from "next/link";
import { requireCurrentTeam, isTeamStaff } from "../../lib/auth/get-current-team";
import { courseLibraryEnabled, courseLibraryFixturesEnabled, courseLibraryStorageEnabled } from "../../lib/course-library/server";
import { CourseLibraryBrowser } from "../../components/courses/course-library-browser";
import { EmptyState, PageHeader, secondaryButtonClassName } from "../../components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function CourseLibraryPage() {
  const current = await requireCurrentTeam();
  const returnPath = isTeamStaff(current.role) ? "/courses" : "/enter-score";
  return (
    <section className="space-y-6">
      <PageHeader eyebrow="Course Setup" title="Universal Course Library"
        description="Search for a course, select the rated tee and preview its scorecard. This development preview does not create or change team courses or rounds."
        action={<Link className={secondaryButtonClassName} href={returnPath}>Back to {isTeamStaff(current.role) ? "Courses" : "Enter Score"}</Link>} />
      {courseLibraryEnabled() ? <CourseLibraryBrowser fixtureMode={courseLibraryFixturesEnabled()} storageMode={courseLibraryStorageEnabled()} /> :
        <EmptyState title="Course library preview is disabled" message="This development-only feature is not enabled in the current environment. Existing course setup and score entry remain available." />}
    </section>
  );
}
