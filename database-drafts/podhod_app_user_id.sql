begin;

-- Register existing accounts before attaching the new trigger.
lock table podhod_private.seats in share row exclusive mode;
lock table public.podhod_journal in access exclusive mode;

create table podhod_private.app_users (
  id uuid primary key default pg_catalog.gen_random_uuid()
);

create table podhod_private.auth_accounts (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  app_user_id uuid not null unique references podhod_private.app_users(id)
);

alter table podhod_private.app_users enable row level security;
alter table podhod_private.auth_accounts enable row level security;
revoke all on podhod_private.app_users, podhod_private.auth_accounts from public, anon, authenticated;

insert into podhod_private.app_users (id)
select user_id from podhod_private.seats
union
select user_id from public.podhod_journal;

insert into podhod_private.auth_accounts (auth_user_id, app_user_id)
select id, id from podhod_private.app_users;

create function podhod_private.assign_app_user_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_id uuid;
begin
  if not exists (
    select 1 from podhod_private.auth_accounts where auth_user_id = new.user_id
  ) then
    insert into podhod_private.app_users default values returning id into app_id;
    insert into podhod_private.auth_accounts (auth_user_id, app_user_id)
      values (new.user_id, app_id);
  end if;
  return new;
end;
$$;
revoke all on function podhod_private.assign_app_user_id() from public, anon, authenticated;

create trigger podhod_app_user_for_seat
after insert on podhod_private.seats
for each row execute function podhod_private.assign_app_user_id();

create function podhod_private.current_app_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select app_user_id from podhod_private.auth_accounts
  where auth_user_id = auth.uid() and podhod_private.is_owner();
$$;
revoke all on function podhod_private.current_app_user_id() from public, anon, authenticated;
grant execute on function podhod_private.current_app_user_id() to authenticated;

-- Public clients send revision and journal only. Keep the existing RPC shape
-- so previously installed PWA releases continue to work.
alter table public.podhod_journal drop constraint podhod_journal_user_id_fkey;
alter table public.podhod_journal rename column user_id to app_user_id;
alter table public.podhod_journal alter column app_user_id set default podhod_private.current_app_user_id();
alter table public.podhod_journal add constraint podhod_journal_app_user_id_fkey
  foreign key (app_user_id) references podhod_private.app_users(id);

alter policy journal_read on public.podhod_journal
  using (app_user_id = (select podhod_private.current_app_user_id()));
alter policy journal_create on public.podhod_journal
  with check (app_user_id = (select podhod_private.current_app_user_id()));
alter policy journal_write on public.podhod_journal
  using (app_user_id = (select podhod_private.current_app_user_id()))
  with check (app_user_id = (select podhod_private.current_app_user_id()));

create or replace function public.podhod_read()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  app_id uuid := podhod_private.current_app_user_id();
begin
  if app_id is null then
    raise exception 'Session required' using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'owner', auth.uid(),
    'app_user_id', app_id,
    'entry', (
      select pg_catalog.jsonb_build_object('revision',revision,'journal',journal,'updated_at',updated_at)
      from public.podhod_journal where app_user_id = app_id
    )
  );
end;
$$;

commit;
