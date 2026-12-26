-- Deploy before serving the matching Pages release. No assignment rows are rewritten.
begin;

alter table public.assignments add column if not exists due_at timestamptz;
comment on column public.assignments.due_at is 'Absolute due instant; due is the entered Egypt date and can stand alone.';

alter table public.assignments drop constraint if exists assignment_due_at_requires_date;
alter table public.assignments add constraint assignment_due_at_requires_date
  check (due_at is null or (due is not null and (due_at at time zone 'Africa/Cairo')::date = due));

-- The legacy assign_lib RPC is unchanged for cached clients, unassign and linked materials.
create or replace function public.assign_library_assignment(
  p_id uuid, p_aud uuid[], p_due date, p_due_at timestamptz, p_max_marks integer
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  actor_role text := public.my_role();
  prev_marks integer;
begin
  if actor is null or coalesce(actor_role, '') not in ('teacher', 'admin') then
    raise exception using errcode = '42501', message = 'assignment_access_denied';
  end if;
  if p_max_marks is null or p_max_marks < 1 or
     (p_due_at is not null and (p_due is null or (p_due_at at time zone 'Africa/Cairo')::date <> p_due)) then
    raise exception using errcode = '22023', message = 'invalid_assignment_settings';
  end if;
  if p_aud is not null and cardinality(p_aud) = 0 then
    raise exception using errcode = '22023', message = 'empty_assignment_audience';
  end if;

  select a.max_marks into prev_marks
  from public.assignments a
  where a.id = p_id and a.lib is true and a.kind is distinct from 'adventure'
    and (actor_role = 'admin' or exists (
      select 1 from public.teacher_subjects ts where ts.teacher_id = actor and ts.subj = a.subj
    ))
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'assignment_access_denied';
  end if;

  if p_aud is not null and exists (
    select 1 from unnest(p_aud) chosen(id)
    where not exists (select 1 from public.profiles p where p.id = chosen.id and p.role = 'student')
      or (actor_role = 'teacher' and not exists (
        select 1 from public.student_subjects ss
        join public.teacher_subjects ts on ts.subj = ss.subj and ts.teacher_id = actor
        where ss.student_id = chosen.id
      ))
  ) then
    raise exception using errcode = '42501', message = 'assignment_audience_denied';
  end if;

  if p_max_marks is distinct from prev_marks and exists (
    select 1 from public.submissions s where s.assignment_id = p_id
  ) then
    raise exception using errcode = '22023', message = 'assignment_marks_locked';
  end if;

  update public.assignments
  set audience = p_aud, assigned_at = now(), due = p_due,
      due_at = p_due_at, max_marks = p_max_marks
  where id = p_id;
end;
$function$;

revoke all on function public.assign_library_assignment(uuid, uuid[], date, timestamptz, integer) from public, anon;
grant execute on function public.assign_library_assignment(uuid, uuid[], date, timestamptz, integer) to authenticated;
-- Serialize a quiz's existing score calculation with edits to its maximum marks.
-- Keep the existing scoring, eligibility, answer key, and grants unchanged.
do $quiz_lock$
declare
  fn regprocedure := to_regprocedure('public.submit_quiz(uuid,integer[])');
  def text;
  old_clause text := 'where id=p_assignment and (audience is null or auth.uid()=any(audience));';
  locked_clause text := 'where id=p_assignment and (audience is null or auth.uid()=any(audience)) for share;';
begin
  if fn is null then raise exception 'submit_quiz_missing'; end if;
  def := pg_get_functiondef(fn);
  if strpos(def, locked_clause)>0 then return; end if;
  if (length(def)-length(replace(def,old_clause,'')))<>length(old_clause) then
    raise exception 'submit_quiz_changed_before_release';
  end if;
  execute replace(def,old_clause,locked_clause);
end;
$quiz_lock$;

notify pgrst, 'reload schema';
commit;
