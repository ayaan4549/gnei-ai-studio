-- Private preview: only invited testers can create accounts.
-- Every new auth user (self sign-up or admin-created) must have an allowlisted email.
create table if not exists public.signup_allowlist (
  email text primary key check (email = lower(email)),
  note text,
  created_at timestamptz not null default now()
);
alter table public.signup_allowlist enable row level security;
-- RLS: only admins can read; nobody but the service role can write.
-- (A trigger function cannot be executed directly, so no extra revoke is needed.)
create policy "Admins read allowlist" on public.signup_allowlist
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));

-- Allowlist enforcement switch lives in admin_settings so it can be turned off at launch.
insert into public.admin_settings (key, value)
values ('signup_allowlist_enabled', 'true'::jsonb)
on conflict (key) do nothing;

create or replace function public.enforce_signup_allowlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _enabled boolean;
begin
  select coalesce((value)::boolean, true) into _enabled
  from public.admin_settings where key = 'signup_allowlist_enabled';
  if coalesce(_enabled, true)
     and not exists (select 1 from public.signup_allowlist a where a.email = lower(new.email)) then
    raise exception 'Sign-up is limited to invited testers during the private preview.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger enforce_signup_allowlist
  before insert on auth.users
  for each row execute function public.enforce_signup_allowlist();
