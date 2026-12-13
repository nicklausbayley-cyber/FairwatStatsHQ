\set ON_ERROR_STOP on
select jsonb_build_object(
 'teams',jsonb_build_array((select count(*) from public.teams),(select md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'[]')) from public.teams t)),
 'courses',jsonb_build_array((select count(*) from public.courses),(select md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'[]')) from public.courses t)),
 'course_holes',jsonb_build_array((select count(*) from public.course_holes),(select md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'[]')) from public.course_holes t)),
 'events',jsonb_build_array((select count(*) from public.events),(select md5(coalesce(jsonb_agg(to_jsonb(t)-'library_version_id'-'library_scorecard' order by id)::text,'[]')) from public.events t)),
 'rounds',jsonb_build_array((select count(*) from public.rounds),(select md5(coalesce(jsonb_agg(to_jsonb(t)-'library_version_id'-'library_scorecard' order by id)::text,'[]')) from public.rounds t)),
 'round_holes',jsonb_build_array((select count(*) from public.round_holes),(select md5(coalesce(jsonb_agg(to_jsonb(t) order by id)::text,'[]')) from public.round_holes t))
)::text;
