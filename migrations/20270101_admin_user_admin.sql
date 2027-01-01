-- Admin: edit any user's profile, and send any user a welcome / password-setup link.
-- Apply before the matching front-end release. Existing users are not changed.

begin;

-- 1) Admin can edit any user: name, username, whatsapp, email, role, subjects.
create or replace function public.admin_update_user_profile(
  p_user uuid,
  p_name text,
  p_username text,
  p_whatsapp text,
  p_email text,
  p_role text,
  p_subjects text[]
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  cur_username text;
  new_username text;
  new_phone text;
  new_email text;
begin
  if auth.uid() is null or coalesce(public.my_role(), '') <> 'admin' then
    raise exception using errcode = '42501', message = 'admin_access_denied';
  end if;
  if p_user is null then
    raise exception using errcode = '22023', message = 'user_required';
  end if;

  select username into cur_username from public.profiles where id = p_user;
  if cur_username is null then
    raise exception using errcode = '22023', message = 'user_not_found';
  end if;

  if nullif(btrim(p_name), '') is null or length(btrim(p_name)) > 100 then
    raise exception using errcode = '22023', message = 'name_required';
  end if;

  new_username := lower(btrim(coalesce(p_username, cur_username)));
  if new_username !~ '^[a-z0-9_]{3,20}$' then
    raise exception using errcode = '22023', message = 'bad_username';
  end if;
  if new_username <> cur_username
     and exists (select 1 from public.profiles where username = new_username and id <> p_user) then
    raise exception using errcode = '23505', message = 'username_taken';
  end if;

  if p_role is null or p_role not in ('student','teacher','admin') then
    raise exception using errcode = '22023', message = 'bad_role';
  end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    raise exception using errcode = '22023', message = 'cannot_demote_self';
  end if;

  new_phone := nullif(btrim(coalesce(p_whatsapp, '')), '');
  new_email := nullif(btrim(coalesce(p_email, '')), '');
  if new_email is not null and new_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using errcode = '22023', message = 'bad_email';
  end if;

  update public.profiles
     set full_name = btrim(p_name),
         username  = new_username,
         role      = p_role
   where id = p_user;

  if new_username <> cur_username then
    update auth.users
       set email = new_username || '@tilmeez.app',
           updated_at = now()
     where id = p_user;
  end if;

  insert into public.contacts(user_id, whatsapp, email, updated_at)
  values (p_user, new_phone, new_email, now())
  on conflict (user_id) do update
     set whatsapp = excluded.whatsapp,
         email = excluded.email,
         updated_at = now();

  -- Subjects belong to exactly one role, so switching role clears the other list.
  delete from public.teacher_subjects where teacher_id = p_user;
  delete from public.student_subjects where student_id = p_user;
  if p_role = 'teacher' and coalesce(array_length(p_subjects, 1), 0) > 0 then
    insert into public.teacher_subjects(teacher_id, subj)
    select p_user, s from unnest(p_subjects) as s where s is not null
    on conflict do nothing;
  elsif p_role = 'student' and coalesce(array_length(p_subjects, 1), 0) > 0 then
    insert into public.student_subjects(student_id, subj)
    select p_user, s from unnest(p_subjects) as s where s is not null
    on conflict do nothing;
  end if;

  return jsonb_build_object('ok', true, 'username', new_username, 'role', p_role);
end;
$function$;

revoke all on function public.admin_update_user_profile(uuid,text,text,text,text,text,text[]) from public, anon, authenticated;
grant execute on function public.admin_update_user_profile(uuid,text,text,text,text,text,text[]) to authenticated;

-- 2) Admin can produce a welcome / password-setup link for any other user.
--    It sets an unknown random password, so only the link lets the user back in.
create or replace function public.admin_user_setup_link(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  token text;
  temp_password text;
  initial_hash text;
  expires timestamptz;
  target record;
begin
  if auth.uid() is null or coalesce(public.my_role(), '') <> 'admin' then
    raise exception using errcode = '42501', message = 'admin_access_denied';
  end if;
  if p_user = auth.uid() then
    raise exception using errcode = '22023', message = 'self_not_allowed';
  end if;

  select p.id, p.username, p.full_name, p.role into target
  from public.profiles p where p.id = p_user;
  if target.id is null then
    raise exception using errcode = '22023', message = 'user_not_found';
  end if;

  token := encode(extensions.gen_random_bytes(32), 'hex');
  temp_password := encode(extensions.gen_random_bytes(32), 'hex');

  update auth.users
     set encrypted_password = extensions.crypt(temp_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = p_user;

  select u.encrypted_password into strict initial_hash from auth.users u where u.id = p_user;
  if initial_hash is null or initial_hash = '' then
    raise exception using errcode = '22023', message = 'setup_creation_failed';
  end if;

  expires := clock_timestamp() + interval '24 hours';
  delete from tilmeez_private.student_setup_links
   where expires_at <= clock_timestamp() or student_id = p_user;
  insert into tilmeez_private.student_setup_links(token_hash, student_id, initial_password_fingerprint, expires_at)
  values (sha256(convert_to(token, 'UTF8')), p_user, sha256(convert_to(initial_hash, 'UTF8')), expires);

  return jsonb_build_object(
    'token', token,
    'expires_at', expires,
    'username', target.username,
    'full_name', target.full_name,
    'role', target.role,
    'whatsapp', (select c.whatsapp from public.contacts c where c.user_id = p_user),
    'email', (select c.email from public.contacts c where c.user_id = p_user)
  );
end;
$function$;

revoke all on function public.admin_user_setup_link(uuid) from public, anon, authenticated;
grant execute on function public.admin_user_setup_link(uuid) to authenticated;

commit;
