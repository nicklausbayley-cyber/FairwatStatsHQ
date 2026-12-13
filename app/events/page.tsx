import {getTeamFavorites} from "../../lib/course-library/favorites-server";
import { libraryRecordWritesEnabled,libraryProductionWritesEnabled } from "../../lib/course-library/persistence";
import { EventsList } from "../../components/events/events-list";
import { requireTeamStaff } from "../../lib/auth/get-current-team";
import { getTeamEvents } from "../../lib/events/events";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const currentTeam = await requireTeamStaff();
  const eventsData = await getTeamEvents(currentTeam);

  const favorites=await getTeamFavorites(currentTeam);
  return <EventsList savedLibraryCourses={favorites.rows} eventsData={eventsData} showAddEventForm teamId={currentTeam.team.id} libraryLocalWrites={libraryRecordWritesEnabled(currentTeam.team.id)} libraryProductionWrites={libraryProductionWritesEnabled(currentTeam.team.id)} previewReadOnly={process.env.VERCEL_ENV !== "production"} />;
}
