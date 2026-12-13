import {libraryLocalWritesEnabled} from "../course-library/persistence";
import type {CourseScorecard} from "../course-library/model";
import { getActiveSeasonForTeam } from "../seasons/active-season";
import { getConfiguredHoleCount, type EventHoleSelection } from "./hole-selection";
import type { CurrentTeamContext } from "../auth/get-current-team";

export type EventListRow = {
  id: string;
  name: string;
  event_type: "practice" | "match" | "invitational" | "qualifier" | "tournament";
  event_date: string;
  course_name: string | null;
  course_id: string | null;
  hole_selection: EventHoleSelection | null;
  location: string | null;
  libraryScorecard?:CourseScorecard|null;
};

export type EventCourseOption = {
  id: string;
  name: string;
  location: string | null;
  configuredHoles: 9 | 18 | null;
};

export type EventsData =
  | {
      status: "ready";
      teamName: string;
      activeSeasonName: string | null;
      events: EventListRow[];
      courses: EventCourseOption[];
    }
  | {
      status: "empty";
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

export async function getTeamEvents(
  currentTeam: CurrentTeamContext
): Promise<EventsData> {
  try {
    const { supabase, team } = currentTeam;

    const activeSeason = await getActiveSeasonForTeam(supabase, team.id);
    const eventsQuery = supabase
      .from("events")
      .select("id, name, event_type, event_date, course_name, course_id, hole_selection, location")
      .eq("team_id", team.id);

    const [eventsResult, coursesResult] = await Promise.all([
      (activeSeason ? eventsQuery.eq("season_id", activeSeason.id) : eventsQuery)
        .order("event_date", { ascending: true })
        .order("name", { ascending: true }),
      supabase.from("courses").select("id,name,location")
        .eq("team_id", team.id).order("name")
    ]);
    const { data: events, error: eventsError } = eventsResult;
    if (coursesResult.error) {
      return { status: "error", message: coursesResult.error.message };
    }

    const courseRows = coursesResult.data ?? [];
    const courseIds = courseRows.map(course => course.id);
    const holesResult = courseIds.length
      ? await supabase.from("course_holes").select("course_id,hole_number").in("course_id", courseIds)
      : { data: [] as Array<{ course_id: string; hole_number: number }>, error: null };
    if (holesResult.error) {
      return { status: "error", message: holesResult.error.message };
    }

    const courses: EventCourseOption[] = courseRows.map(course => ({
      ...course,
      configuredHoles: getConfiguredHoleCount(
        (holesResult.data ?? []).filter(hole => hole.course_id === course.id).map(hole => hole.hole_number)
      )
    }));

    if (eventsError) {
      return {
        status: "error",
        message: eventsError.message
      };
    }

    const listed:EventListRow[]=events??[];
    if(libraryLocalWritesEnabled()){
      for(let offset=0;offset<listed.length;offset+=100){
        const {data,error}=await supabase.from("events").select("id,library_scorecard").eq("team_id",team.id).in("id",listed.slice(offset,offset+100).map(e=>e.id));
        if(error)return {status:"error",message:"Saved library scorecards are unavailable in the local test schema."};
        for(const row of data??[]){const item=listed.find(e=>e.id===row.id);if(item)item.libraryScorecard=row.library_scorecard as unknown as CourseScorecard|null;}
      }
    }
    return {
      status: "ready",
      teamName: team.name,
      activeSeasonName: activeSeason?.name ?? null,
      events: listed,
      courses
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to load event data."
    };
  }
}
