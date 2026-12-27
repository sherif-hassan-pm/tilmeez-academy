-- Apply before serving the matching Pages release. Creates one admin-only function; deletes nothing on its own.
begin;

create or replace function public.admin_purge_chat_messages(p_before timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  removed integer;
begin
  if actor is null or coalesce(public.my_role(), '') <> 'admin' then
    raise exception using errcode = '42501', message = 'chat_purge_denied';
  end if;
  if p_before is null then
    raise exception using errcode = '22023', message = 'chat_purge_needs_cutoff';
  end if;

  with gone as (
    delete from public.chat_messages m
    where m.created_at < p_before
    returning 1
  )
  select count(*)::integer into removed from gone;

  return removed;
end
$function$;

revoke all on function public.admin_purge_chat_messages(timestamptz) from public, anon;
grant execute on function public.admin_purge_chat_messages(timestamptz) to authenticated;

commit;
