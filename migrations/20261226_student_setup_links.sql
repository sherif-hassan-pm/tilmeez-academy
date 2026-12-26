-- Apply before the corresponding front-end release. No existing users are changed.
begin;

create schema if not exists tilmeez_private;
revoke all on schema tilmeez_private from public, anon, authenticated;
create table if not exists tilmeez_private.student_setup_links (
  token_hash bytea primary key,
  student_id uuid not null unique references auth.users(id) on delete cascade,
  initial_password_fingerprint bytea not null,
  expires_at timestamptz not null
);
alter table tilmeez_private.student_setup_links enable row level security;
revoke all on table tilmeez_private.student_setup_links from public, anon, authenticated;

create or replace function public.teacher_create_student_with_setup_link(
  p_username text, p_name text, p_subjects text[], p_whatsapp text, p_email text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  token text;
  temp_password text;
  target uuid;
  initial_hash text;
  expires timestamptz;
begin
  if auth.uid() is null or coalesce(public.my_role(), '') <> 'teacher' then
    raise exception using errcode = '42501', message = 'setup_access_denied';
  end if;
  if nullif(btrim(p_whatsapp),'') is null and nullif(btrim(p_email),'') is null then
    raise exception using errcode = '22023', message = 'setup_contact_required';
  end if;
  token := encode(extensions.gen_random_bytes(32),'hex');
  temp_password := encode(extensions.gen_random_bytes(32),'hex');
  perform public.teacher_create_student(p_username,temp_password,p_name,p_subjects,p_whatsapp,p_email);
  select u.id,u.encrypted_password into strict target,initial_hash
  from auth.users u
  join public.profiles p on p.id=u.id
  where p.username=lower(btrim(p_username)) and p.role='student';
  if initial_hash is null or initial_hash='' then
    raise exception using errcode = '22023', message = 'setup_creation_failed';
  end if;
  expires := clock_timestamp() + interval '24 hours';
  delete from tilmeez_private.student_setup_links where expires_at <= clock_timestamp();
  insert into tilmeez_private.student_setup_links(token_hash,student_id,initial_password_fingerprint,expires_at)
  values (sha256(convert_to(token,'UTF8')),target,sha256(convert_to(initial_hash,'UTF8')),expires);
  return jsonb_build_object('token',token,'expires_at',expires);
end;
$function$;

create or replace function public.redeem_student_setup_link(p_token text,p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  fingerprint bytea;
  link tilmeez_private.student_setup_links%rowtype;
  changed integer;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_password is null or
     char_length(p_password) < 12 or octet_length(p_password) > 72 then
    return false;
  end if;
  fingerprint := sha256(convert_to(p_token,'UTF8'));
  select * into link from tilmeez_private.student_setup_links
    where token_hash=fingerprint and expires_at>clock_timestamp() for update;
  if not found or link.expires_at<=clock_timestamp() then return false; end if;
  update auth.users u
    set encrypted_password=extensions.crypt(p_password,extensions.gen_salt('bf',10)),updated_at=now()
    where u.id=link.student_id and sha256(convert_to(u.encrypted_password,'UTF8'))=link.initial_password_fingerprint
      and exists (select 1 from public.profiles p where p.id=u.id and p.role='student');
  get diagnostics changed=row_count;
  delete from tilmeez_private.student_setup_links where token_hash=fingerprint;
  return changed=1;
end;
$function$;

revoke all on function public.teacher_create_student_with_setup_link(text,text,text[],text,text) from public,anon,authenticated;
grant execute on function public.teacher_create_student_with_setup_link(text,text,text[],text,text) to authenticated;
revoke all on function public.redeem_student_setup_link(text,text) from public,anon,authenticated;
grant execute on function public.redeem_student_setup_link(text,text) to anon;
notify pgrst, 'reload schema';
commit;
