-- Survey results use one statement snapshot and the immutable questionnaire
-- attached to each submission. Only the application service can call this read.
create index validation_survey_submissions_owner_plan_idx
  on public.validation_survey_submissions (owner_id, survey_plan_version_id);

create function public.validation_survey_questionnaire_results(
  p_owner_id uuid,
  p_plan_id uuid,
  p_answer_offset integer default 0
) returns jsonb language sql stable security invoker
set search_path = ''
as $$
  with plan as (
    select id, questions
    from public.validation_survey_plan_versions
    where id = p_plan_id and owner_id = p_owner_id
      and p_answer_offset between 0 and 1000000
  ), submissions as materialized (
    select s.id, s.submitted_at
    from public.validation_survey_submissions s
    join plan p on s.survey_plan_version_id = p.id
    where s.owner_id = p_owner_id
  ), answers as materialized (
    select a.question_id, a.question_type, a.raw_answer, s.id, s.submitted_at
    from submissions s
    join public.validation_survey_answers a on a.submission_id = s.id
    where a.owner_id = p_owner_id and a.survey_plan_version_id = p_plan_id
      and case a.question_type
        when 'multiple_choice' then
          case when jsonb_typeof(a.raw_answer) = 'array' then jsonb_array_length(a.raw_answer) > 0 else false end
        when 'number' then jsonb_typeof(a.raw_answer) = 'number'
        else jsonb_typeof(a.raw_answer) = 'string' and (a.raw_answer #>> '{}') ~ '[^[:space:]]'
      end
  ), question_results as (
    select q.ordinality, question_answers.result
    from plan p
    cross join lateral jsonb_array_elements(p.questions) with ordinality q(definition, ordinality)
    cross join lateral (
      with matching as materialized (
        select * from answers
        where question_id = q.definition->>'questionRef' and question_type = q.definition->>'type'
      )
      select
      jsonb_build_object(
            'questionRef', q.definition->>'questionRef',
            'answered', (select count(*) from matching),
            'choices', coalesce((
              select jsonb_agg(jsonb_build_object('value', opt.value, 'count', (
                select count(*) from matching a
                where a.raw_answer = opt.value or a.raw_answer @> jsonb_build_array(opt.value)
              )) order by opt.ordinality)
              from jsonb_array_elements(case when jsonb_typeof(q.definition->'options') = 'array' then q.definition->'options' else '[]'::jsonb end) with ordinality opt(value, ordinality)
            ), '[]'::jsonb),
            'numbers', case when q.definition->>'type' = 'number' then (
              select jsonb_build_object('min', min(value), 'max', max(value), 'mean', avg(value))
              from (select (raw_answer #>> '{}')::numeric as value from matching) numbers
            ) end,
            'values', case when q.definition->>'type' in ('short_text', 'long_text', 'number') then coalesce((
              select jsonb_agg(recent.raw_answer order by recent.submitted_at desc, recent.id desc)
              from (
                select a.raw_answer, a.submitted_at, a.id from matching a
                order by a.submitted_at desc, a.id desc
                offset p_answer_offset limit 20
              ) recent
            ), '[]'::jsonb) else '[]'::jsonb end
          ) as result
    ) question_answers
  )
  select jsonb_build_object(
    'submissionCount', (select count(*) from submissions),
    'questions', (select jsonb_agg(result order by ordinality) from question_results)
  ) from plan;
$$;

revoke all on function public.validation_survey_questionnaire_results(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.validation_survey_questionnaire_results(uuid, uuid, integer)
  to service_role;
