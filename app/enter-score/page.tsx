import {getTeamFavorites} from "../../lib/course-library/favorites-server";
import { libraryRecordWritesEnabled,libraryProductionWritesEnabled,librarySchemaReady } from "../../lib/course-library/persistence";
import type {SavedLibraryEvent} from "../../lib/course-library/records";
import type {CourseScorecard} from "../../lib/course-library/model";
import { getActiveSeasonForTeam } from "../../lib/seasons/active-season";
import type { EventHoleSelection } from "../../lib/events/hole-selection";
import {
  requireCurrentTeam,
  type CurrentTeamContext
} from "../../lib/auth/get-current-team";
import { Badge, EmptyState, PageHeader } from "../../components/ui/primitives";
import { offseasonPreviewEnabled, offseasonWritesEnabled,offseasonProductionEnabled } from "../../lib/offseason/server";
import { ScoreForm } from "./score-form";
import { CourseLibraryScoreEntry } from "../../components/rounds/course-library-score-entry";
import Link from "next/link";
import { courseLibraryEnabled, courseLibraryFixturesEnabled, courseLibraryStorageEnabled, courseLibraryProductionEnabled } from "../../lib/course-library/server";

export const dynamic = "force-dynamic";

type PlayerOption = {
  id: string;
  firstName: string;
  lastName: string;
};

type EventOption = {
  id: string;
  name: string;
  eventDate: string;
  eventType: string;
  courseId: string | null;
  holeSelection: EventHoleSelection | null;
};

type CourseOption = {
  id: string;
  name: string;
  location: string | null;
};

type EnterScoreState =
  | {
      status: "ready";
      teamId: string;
      teamName: string;
      activeSeasonName: string | null;
      players: PlayerOption[];
      events: EventOption[];
      courses: CourseOption[];
      isPlayerEntryLocked: boolean;
    }
  | {
      status: "empty";
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

async function getEnterScoreData(
  currentTeam: CurrentTeamContext
): Promise<EnterScoreState> {
  try {
    const { supabase, team, profile, role } = currentTeam;

    const activeSeason = await getActiveSeasonForTeam(supabase, team.id);
    const eventsQuery = supabase
      .from("events")
      .select("id, name, event_date, event_type, course_id, hole_selection")
      .eq("team_id", team.id);

    const eventsRequest = (activeSeason
      ? eventsQuery.eq("season_id", activeSeason.id)
      : eventsQuery
    )
      .order("event_date", { ascending: false })
      .order("name", { ascending: true });

    const coursesRequest = supabase
      .from("courses")
      .select("id, name, location")
      .eq("team_id", team.id)
      .order("name", { ascending: true });

    if (role === "player") {
      const { data: player, error: playerError } = await supabase
        .from("players")
        .select("id, first_name, last_name, status")
        .eq("team_id", team.id)
        .eq("profile_id", profile.id)
        .maybeSingle();

      if (playerError) {
        return {
          status: "error",
          message: playerError.message
        };
      }

      if (!player) {
        return {
          status: "empty",
          message:
            "Your player profile is not connected yet. Please contact your coach."
        };
      }

      if (player.status !== "active") {
        return {
          status: "empty",
          message:
            "Your player profile is not active yet. Please contact your coach."
        };
      }

      const [eventsResult, coursesResult] = await Promise.all([
        eventsRequest,
        coursesRequest
      ]);

      if (eventsResult.error) {
        return {
          status: "error",
          message: eventsResult.error.message
        };
      }

      if (coursesResult.error) {
        return {
          status: "error",
          message: coursesResult.error.message
        };
      }

      return {
        status: "ready",
        teamId: team.id,
        teamName: team.name,
        activeSeasonName: activeSeason?.name ?? null,
        isPlayerEntryLocked: true,
        players: [
          {
            id: player.id,
            firstName: player.first_name,
            lastName: player.last_name
          }
        ],
        events: (eventsResult.data ?? []).map((event) => ({
          id: event.id,
          name: event.name,
          eventDate: event.event_date,
          eventType: event.event_type,
          courseId: event.course_id,
          holeSelection: event.hole_selection
        })),
        courses: (coursesResult.data ?? []).map((course) => ({
          id: course.id,
          name: course.name,
          location: course.location
        }))
      };
    }

    const [playersResult, eventsResult, coursesResult] = await Promise.all([
      supabase
        .from("players")
        .select("id, first_name, last_name")
        .eq("team_id", team.id)
        .eq("status", "active")
        .order("last_name", { ascending: true })
        .order("first_name", { ascending: true }),
      eventsRequest,
      coursesRequest
    ]);

    if (playersResult.error) {
      return {
        status: "error",
        message: playersResult.error.message
      };
    }

    if (eventsResult.error) {
      return {
        status: "error",
        message: eventsResult.error.message
      };
    }

    if (coursesResult.error) {
      return {
        status: "error",
        message: coursesResult.error.message
      };
    }

    return {
      status: "ready",
      teamId: team.id,
      teamName: team.name,
      activeSeasonName: activeSeason?.name ?? null,
      isPlayerEntryLocked: false,
      players: (playersResult.data ?? []).map((player) => ({
        id: player.id,
        firstName: player.first_name,
        lastName: player.last_name
      })),
      events: (eventsResult.data ?? []).map((event) => ({
        id: event.id,
        name: event.name,
        eventDate: event.event_date,
        eventType: event.event_type,
          courseId: event.course_id,
          holeSelection: event.hole_selection
      })),
      courses: (coursesResult.data ?? []).map((course) => ({
        id: course.id,
        name: course.name,
        location: course.location
      }))
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to load score entry data."
    };
  }
}

export default async function EnterScorePage() {
  const currentTeam = await requireCurrentTeam();
  const scoreEntry = await getEnterScoreData(currentTeam);

  if (scoreEntry.status === "error") {
    return (
      <section className="space-y-6">
        <EnterScoreHeader />
        <EmptyState title="Score entry unavailable" message={scoreEntry.message} />
      </section>
    );
  }

  if (scoreEntry.status === "empty") {
    return (
      <section className="space-y-6">
        <EnterScoreHeader />
        <EmptyState message={scoreEntry.message} />
      </section>
    );
  }

  const favorites=await getTeamFavorites(currentTeam);
  const localWrites=libraryRecordWritesEnabled(currentTeam.team.id);
  const productionWrites=libraryProductionWritesEnabled(currentTeam.team.id);
  const libraryEvents:SavedLibraryEvent[]=[];
  if(librarySchemaReady()&&scoreEntry.events.length){
    const ids=scoreEntry.events.map(e=>e.id);
    // Query new schema only in the explicitly enabled disposable test environment.
    for(let offset=0;offset<ids.length;offset+=100){
      const {data,error}=await currentTeam.supabase.from("events").select("id,name,event_date,library_scorecard").eq("team_id",scoreEntry.teamId).in("id",ids.slice(offset,offset+100)).not("library_scorecard","is",null);
      if(error)return <section className="space-y-6"><EnterScoreHeader/><EmptyState title="Local library unavailable" message="Apply the candidate reference schema to your disposable test database."/></section>;
      for(const row of data??[])libraryEvents.push({id:row.id,name:row.name,eventDate:row.event_date,card:row.library_scorecard as unknown as CourseScorecard});
    }
  }
  const productionDiscovery=courseLibraryProductionEnabled(currentTeam.team.id);
  const Form = courseLibraryEnabled(currentTeam.team.id) && (!productionDiscovery||productionWrites) ? CourseLibraryScoreEntry : ScoreForm;
  return (
    <section className="space-y-6">
      <EnterScoreHeader
        teamName={scoreEntry.teamName}
        activeSeasonName={scoreEntry.activeSeasonName}
      />

      {productionDiscovery&&!productionWrites?<Link href="/course-library" className="inline-flex rounded-md border border-green-700 px-4 py-2 text-sm font-semibold text-green-800">Explore Universal Course Library (discovery pilot)</Link>:null}
      {scoreEntry.players.length === 0 ? (
        <EmptyState message="No active players found for this team yet." />
      ) : (
        <Form
          offseasonPreview={offseasonPreviewEnabled(currentTeam.team.id)}
          offseasonPersist={offseasonWritesEnabled(currentTeam.team.id)}
          offseasonProduction={offseasonProductionEnabled(currentTeam.team.id)}
          fixtureMode={courseLibraryFixturesEnabled()}
          storageMode={courseLibraryStorageEnabled(currentTeam.team.id)}
          teamId={scoreEntry.teamId}
          activeSeasonName={scoreEntry.activeSeasonName}
          players={scoreEntry.players}
          events={scoreEntry.events.filter(e=>localWrites||!libraryEvents.some(saved=>saved.id===e.id))}
          libraryEvents={libraryEvents}
          savedLibraryCourses={favorites.rows}
          libraryLocalWrites={localWrites}
          libraryProductionWrites={productionWrites}
          courses={scoreEntry.courses}
          isPlayerEntryLocked={scoreEntry.isPlayerEntryLocked}
          previewReadOnly={process.env.VERCEL_ENV !== "production"}
        />
      )}
    </section>
  );
}

function EnterScoreHeader({
  teamName,
  activeSeasonName
}: {
  teamName?: string;
  activeSeasonName?: string | null;
}) {
  return (
    <PageHeader
      eyebrow="Round Entry"
      title="Enter Score"
      description={
        teamName
          ? `Submit a new round for ${teamName} with summary stats or hole-by-hole scoring.`
          : "Submit scores and golf stats once Supabase data is available."
      }
      meta={
        teamName ? (
          <Badge tone={activeSeasonName ? "green" : "slate"}>
            {activeSeasonName ? `Active: ${activeSeasonName}` : "All seasons"}
          </Badge>
        ) : null
      }
    />
  );
}
