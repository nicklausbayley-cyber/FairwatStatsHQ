import { validateMissDirections, resolveMissDirection, type MissDirection } from "../../../lib/rounds/shot-selection";
import { revalidatePath } from "next/cache";
import { allowedEventHoleSelections, expectedEventHoleNumbers, getConfiguredHoleCount, isEventHoleSelection, type EventHoleSelection } from "../../../lib/events/hole-selection";
import { NextResponse } from "next/server";
import {
  authStatusCode,
  getCurrentTeam,
  isTeamStaff
} from "../../../lib/auth/get-current-team";

export const dynamic = "force-dynamic";

type HoleEntryInput = {
  holeNumber?: number;
  par?: number;
  handicap?: number | null;
  score?: number;
  putts?: number | null;
  fir?: boolean | null;
  gir?: boolean | null;
  firMissDirection?: MissDirection | null;
  girMissDirection?: MissDirection | null;
  penalty?: number | null;
};

type SubmitRoundInput = {
  teamId: string;
  classification?: string;
  playerId: string;
  eventId: string | null;
  courseId?: string | null;
  playedOn: string;
  holes: 9 | 18;
  score: number;
  par: number | null;
  putts: number | null;
  fairwaysHit: number | null;
  fairwaysPossible: number | null;
  greensInRegulation: number | null;
  girPossible: number | null;
  penalties: number | null;
  threePutts: number | null;
  notes: string | null;
  holeEntries?: HoleEntryInput[];
};

type CalculatedHoleTotals = {
  holes: 9 | 18;
  score: number;
  par: number;
  putts: number | null;
  fairwaysHit: number;
  fairwaysPossible: number;
  greensInRegulation: number;
  girPossible: number;
  penalties: number;
  threePutts: number;
};

function isNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isInteger(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isMissingText(value: string | null | undefined) {
  return !value || value.trim().length === 0;
}

function validateNonNegative(label: string, value: number | null) {
  if (value !== null && (!Number.isFinite(value) || value < 0)) {
    return `${label} must be 0 or greater.`;
  }

  return null;
}

function jsonResult(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

function hasHoleEntries(input: SubmitRoundInput) {
  return Array.isArray(input.holeEntries) && input.holeEntries.length > 0;
}

function validateHoleEntries(holeEntries: HoleEntryInput[]) {
  if (holeEntries.length !== 9 && holeEntries.length !== 18) {
    return "Hole-by-hole entry must include 9 or 18 holes.";
  }

  const holeNumbers = new Set<number>();

  for (const hole of holeEntries) {
    if (!isInteger(hole.holeNumber) || hole.holeNumber < 1 || hole.holeNumber > 18) {
      return "Each hole needs a number from 1 to 18.";
    }

    if (holeNumbers.has(hole.holeNumber)) {
      return "Hole numbers must be unique.";
    }

    holeNumbers.add(hole.holeNumber);

    if (!isInteger(hole.par) || hole.par < 3 || hole.par > 6) {
      return `Hole ${hole.holeNumber} par must be between 3 and 6.`;
    }

    const directionError = validateMissDirections(hole, hole.par);
    if (directionError) return `Hole ${hole.holeNumber}: ${directionError}`;

    if (!isInteger(hole.score) || hole.score <= 0) {
      return `Hole ${hole.holeNumber} score is required and must be greater than 0.`;
    }

    if (
      hole.handicap !== null &&
      hole.handicap !== undefined &&
      (!isInteger(hole.handicap) || hole.handicap < 1 || hole.handicap > 18)
    ) {
      return `Hole ${hole.holeNumber} handicap must be between 1 and 18.`;
    }

    if (
      hole.putts !== null &&
      hole.putts !== undefined &&
      (!isInteger(hole.putts) || hole.putts < 0)
    ) {
      return `Hole ${hole.holeNumber} putts must be 0 or greater.`;
    }

    if (
      hole.penalty !== null &&
      hole.penalty !== undefined &&
      (!isInteger(hole.penalty) || hole.penalty < 0)
    ) {
      return `Hole ${hole.holeNumber} penalty strokes must be 0 or greater.`;
    }
  }

  return null;
}

function calculateHoleTotals(holeEntries: HoleEntryInput[]): CalculatedHoleTotals {
  const putts = holeEntries
    .map((hole) => hole.putts)
    .filter((value): value is number => isNumber(value));
  const nonParThreeHoles = holeEntries.filter((hole) => hole.par !== 3);

  return {
    holes: holeEntries.length as 9 | 18,
    score: holeEntries.reduce((total, hole) => total + (hole.score ?? 0), 0),
    par: holeEntries.reduce((total, hole) => total + (hole.par ?? 0), 0),
    putts: putts.length > 0 ? putts.reduce((total, value) => total + value, 0) : null,
    fairwaysHit: nonParThreeHoles.filter((hole) => hole.fir === true).length,
    fairwaysPossible: nonParThreeHoles.length,
    greensInRegulation: holeEntries.filter((hole) => hole.gir === true).length,
    girPossible: holeEntries.length,
    penalties: holeEntries.reduce((total, hole) => total + (hole.penalty ?? 0), 0),
    threePutts: putts.filter((value) => value >= 3).length
  };
}

function validateSummaryInput(input: SubmitRoundInput) {
  if (input.holes !== 9 && input.holes !== 18) {
    return "Holes must be 9 or 18.";
  }

  if (!isNumber(input.score) || input.score <= 0) {
    return "Score is required and must be greater than 0.";
  }

  const nonNegativeChecks = [
    validateNonNegative("Par", input.par),
    validateNonNegative("Putts", input.putts),
    validateNonNegative("Fairways hit", input.fairwaysHit),
    validateNonNegative("Fairways possible", input.fairwaysPossible),
    validateNonNegative("Greens in regulation", input.greensInRegulation),
    validateNonNegative("GIR possible", input.girPossible),
    validateNonNegative("Penalties", input.penalties),
    validateNonNegative("Three-putts", input.threePutts)
  ];
  const nonNegativeError = nonNegativeChecks.find(Boolean);

  if (nonNegativeError) {
    return nonNegativeError;
  }

  if (
    input.fairwaysHit !== null &&
    input.fairwaysPossible !== null &&
    input.fairwaysHit > input.fairwaysPossible
  ) {
    return "Fairways hit cannot exceed fairways possible.";
  }

  if (
    input.greensInRegulation !== null &&
    input.girPossible !== null &&
    input.greensInRegulation > input.girPossible
  ) {
    return "Greens in regulation cannot exceed GIR possible.";
  }

  return null;
}

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "production") {
    return jsonResult("Preview is read-only. No scores were submitted.", 403);
  }

  let input: SubmitRoundInput;

  try {
    input = (await request.json()) as SubmitRoundInput;
  } catch {
    return jsonResult("Could not read score submission.");
  }

  if (input.classification !== undefined && input.classification !== "in_season") {
    return jsonResult("Off-season rounds must use the separate development submission path.", 400);
  }

  if (isMissingText(input.playerId)) {
    return jsonResult("Please choose a player.");
  }

  if (isMissingText(input.playedOn)) {
    return jsonResult("Please enter the played date.");
  }

  const holeEntryMode = hasHoleEntries(input);
  const holeEntries = input.holeEntries ?? [];

  if (holeEntryMode) {
    const holeValidationError = validateHoleEntries(holeEntries);

    if (holeValidationError) {
      return jsonResult(holeValidationError);
    }

    if (isMissingText(input.courseId)) {
      return jsonResult("Course is required for hole-by-hole entry.");
    }
  } else {
    const summaryValidationError = validateSummaryInput(input);

    if (summaryValidationError) {
      return jsonResult(summaryValidationError);
    }
  }

  try {
    const currentTeam = await getCurrentTeam();

    if (!currentTeam.data) {
      return jsonResult(currentTeam.error, authStatusCode(currentTeam.status));
    }

    const { supabase, team, profile, role } = currentTeam.data;

    const { data: player, error: playerError } = await supabase
      .from("players")
      .select("id, profile_id")
      .eq("id", input.playerId)
      .eq("team_id", team.id)
      .maybeSingle();

    if (playerError) {
      return jsonResult(`Could not verify player: ${playerError.message}`, 500);
    }

    if (!player) {
      return jsonResult("Player not found for this team.", 404);
    }

    if (!isTeamStaff(role) && player.profile_id !== profile.id) {
      return jsonResult("Players can only submit their own rounds.", 403);
    }

    let linkedEventCourse: { courseId: string; holeSelection: EventHoleSelection } | null = null;
    let linkedEventPar: number | null = null;

    if (input.eventId) {
      const { data: event, error: eventError } = await supabase
        .from("events")
        .select("id,course_id,hole_selection")
        .eq("id", input.eventId)
        .eq("team_id", team.id)
        .maybeSingle();

      if (eventError) {
        return jsonResult(`Could not verify event: ${eventError.message}`, 500);
      }

      if (!event) {
        return jsonResult("Event not found for this team.", 404);
      }

      if (event.course_id) {
        if (!isEventHoleSelection(event.hole_selection)) {
          return jsonResult("This event needs a valid Front 9, Back 9, or Full 18 selection before scoring.", 409);
        }
        linkedEventCourse = { courseId: event.course_id, holeSelection: event.hole_selection };
      }
    }

    if (linkedEventCourse) {
      if (input.courseId !== linkedEventCourse.courseId) {
        return jsonResult("The selected course must match the event's configured course.", 400);
      }

      const { data: permittedCourse, error: permittedCourseError } = await supabase
        .from("courses").select("id")
        .eq("id", linkedEventCourse.courseId).eq("team_id", team.id).maybeSingle();
      if (permittedCourseError || !permittedCourse) {
        return jsonResult("The event's course is not available for this team.", 403);
      }

      const { data: configuredHoles, error: holeConfigError } = await supabase
        .from("course_holes")
        .select("hole_number,par")
        .eq("course_id", linkedEventCourse.courseId)
        .order("hole_number");
      if (holeConfigError) {
        return jsonResult("Could not verify the event's configured course holes.", 500);
      }

      const availableHoles = configuredHoles ?? [];
      const holeCount = getConfiguredHoleCount(availableHoles.map(hole => hole.hole_number));
      if (!allowedEventHoleSelections(holeCount).includes(linkedEventCourse.holeSelection)) {
        return jsonResult("The event's selected course holes are no longer configured. Check course setup.", 409);
      }

      const expectedNumbers = expectedEventHoleNumbers(linkedEventCourse.holeSelection);
      const official = new Map(availableHoles.map(hole => [hole.hole_number, hole.par]));
      linkedEventPar = expectedNumbers.reduce((sum, number) => sum + (official.get(number) ?? 0), 0);
      if (holeEntryMode) {
        const submitted = new Map(holeEntries.map(hole => [hole.holeNumber, hole]));
        if (
          submitted.size !== expectedNumbers.length ||
          holeEntries.length !== expectedNumbers.length ||
          expectedNumbers.some(number =>
            !submitted.has(number) || submitted.get(number)?.par !== official.get(number))
        ) {
          return jsonResult("Scores must use the exact event holes and their saved par values.", 400);
        }
      } else if (input.holes !== expectedNumbers.length) {
        return jsonResult("This event requires a " + expectedNumbers.length + "-hole score.", 400);
      }
    }

    const { data: activeSeason, error: seasonError } = await supabase
      .from("seasons")
      .select("id")
      .eq("team_id", team.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (seasonError) {
      return jsonResult(`Could not find active season: ${seasonError.message}`, 500);
    }

    if (holeEntryMode && input.courseId) {
      const { data: course, error: courseError } = await supabase
        .from("courses")
        .select("id")
        .eq("id", input.courseId)
        .eq("team_id", team.id)
        .maybeSingle();

      if (courseError) {
        return jsonResult(`Could not verify course: ${courseError.message}`, 500);
      }

      if (!course) {
        return jsonResult("Course not found for this team.", 404);
      }
    }

    const totals = holeEntryMode ? calculateHoleTotals(holeEntries) : null;
    const { data: round, error } = await supabase
      .from("rounds")
      .insert({
        team_id: team.id,
        season_id: activeSeason?.id ?? null,
        event_id: input.eventId || null,
        player_id: input.playerId,
        submitted_by: profile.id,
        played_on: input.playedOn,
        holes: totals?.holes ?? input.holes,
        score: totals?.score ?? input.score,
        par: totals?.par ?? linkedEventPar ?? input.par,
        putts: totals?.putts ?? input.putts,
        fairways_hit: totals?.fairwaysHit ?? input.fairwaysHit,
        fairways_possible: totals?.fairwaysPossible ?? input.fairwaysPossible,
        greens_in_regulation:
          totals?.greensInRegulation ?? input.greensInRegulation,
        gir_possible: totals?.girPossible ?? input.girPossible,
        penalties: totals?.penalties ?? input.penalties,
        three_putts: totals?.threePutts ?? input.threePutts,
        notes: input.notes?.trim() || null
      })
      .select("id")
      .maybeSingle();

    if (error) {
      return jsonResult(`Could not save round: ${error.message}`, 500);
    }

    if (!round) {
      return jsonResult("Round was not saved.", 500);
    }

    if (holeEntryMode) {
      const { error: roundHolesError } = await supabase.from("round_holes").insert(
        holeEntries.map((hole) => ({
          team_id: team.id,
          round_id: round.id,
          player_id: input.playerId,
          event_id: input.eventId || null,
          course_id: input.courseId || null,
          hole_number: hole.holeNumber as number,
          par: hole.par as number,
          handicap: hole.handicap ?? null,
          score: hole.score as number,
          putts: hole.putts ?? null,
          fir: hole.par === 3 ? null : hole.fir ?? false,
          gir: hole.gir ?? false,
          fir_miss_direction: resolveMissDirection("fir", hole.par === 3 ? null : hole.fir ?? false, hole.firMissDirection),
          gir_miss_direction: resolveMissDirection("gir", hole.gir ?? false, hole.girMissDirection),
          penalty: hole.penalty ?? null
        }))
      );

      if (roundHolesError) {
        await supabase.from("rounds").delete().eq("id", round.id);
        return jsonResult(`Could not save hole scores: ${roundHolesError.message}`, 500);
      }
    }

    revalidatePath("/dashboard");
    revalidatePath("/statistics");
    revalidatePath("/coach-insights");
    revalidatePath("/players");
    revalidatePath("/players/[id]", "page");
    revalidatePath("/roster");

    return NextResponse.json(
      { success: true, message: "Round submitted successfully." },
      { status: 201 }
    );
  } catch (error) {
    return jsonResult(
      error instanceof Error
        ? error.message
        : "Could not save round. Please try again.",
      500
    );
  }
}
