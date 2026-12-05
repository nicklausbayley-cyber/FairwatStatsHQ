# FIR/GIR shot tendencies

## Capture
The existing 40px FIR and GIR controls now open a native modal dialog. Choose hit, a direction, or leave the direction unspecified. Unspecified misses display as blank, preserving the previous scorecard behavior. FIR remains unavailable on par 3s. Direction means relative to the fairway or green as viewed from the shot origin. No extra scorecard rows or hole columns are introduced.

## Data and calculation
Deploy the additive migration database/migrations/20261205_add_shot_miss_directions.sql before code using the new columns. No historical rows are rewritten, and existing RLS policies are unchanged. New API clients explicitly send null when clearing directions. Older clients omitting direction on a missed hole retain its saved direction; hits clear directions in the new API.

Statistics shows all formats/sources in the active season, after the player statistics table and before the course breakdown. Its lineup and course/event filters are independent of this panel. Individual player profiles show only the selected authorized player, beneath the performance metrics and above Recent Rounds, using the profile season scope. Coach Insights retains its existing format/source filters. The dashboard no longer loads or displays shot tendencies. Only normalized complete rounds and latest submissions per player/outing are used. Summary-only rounds contribute known misses to coverage but no directions. Distribution denominator is recorded directions; coverage denominator is all known misses. Par-3 FIR is excluded. Practice suggestions require six recorded misses, at least 50% coverage, and one unique leading direction accounting for at least 50% of recorded misses. They are descriptive prompts, not established trends or swing diagnoses.

## Release checklist
- Verify migration in isolated PostgreSQL/Supabase test environment (never on production for test).
- Check test suite and Next.js build; verify mobile dialog, 9/18/back-nine, new and edited rounds, historical rounds, summary-only rounds, and coach team isolation.
- Confirm demo team and coach feedback before production release.
- Apply additive migration before deploying the new app. If rolling back to a pre-feature app after directions have been captured, old edit clients may conflict with direction constraints when changing a miss to a hit. Roll back to a compatibility-aware release or explicitly back up directions before any schema rollback. Do not drop data as a routine rollback.
