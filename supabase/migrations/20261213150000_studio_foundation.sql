create type public.app_role as enum ('admin', 'user');
create type public.studio_creation_kind as enum ('image', 'video');
create type public.studio_job_status as enum ('queued', 'processing', 'completed', 'failed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Creator' check (char_length(display_name) between 1 and 80),
  avatar_url text,
  preferred_aspect_ratio text not null default '16:9' check (preferred_aspect_ratio in ('1:1', '16:9', '9:16', '4:5')),
  email_updates boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  )
$$;

do $$
begin
  if exists (select 1 from pg_policies where roles && array['public', 'anon']::name[] and concat(qual, ' ', with_check) ~ '(^|[^A-Za-z0-9_.]|public\.)has_role\(') then
    raise exception 'a policy that calls has_role still applies to anon: add to authenticated before this revoke';
  end if;
end $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Creators and admins can view profiles"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create policy "Creators can create their own profile"
on public.profiles for insert to authenticated
with check (id = (select auth.uid()));

create policy "Creators can update their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Creators and admins can view roles"
on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind public.studio_creation_kind not null,
  prompt text not null check (char_length(prompt) between 3 and 2000),
  status public.studio_job_status not null default 'queued',
  settings jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
grant select, insert on public.generation_jobs to authenticated;
grant all on public.generation_jobs to service_role;
alter table public.generation_jobs enable row level security;

create index generation_jobs_user_created_idx on public.generation_jobs (user_id, created_at desc);
create index generation_jobs_created_idx on public.generation_jobs (created_at desc);

create policy "Creators and admins can view generation jobs"
on public.generation_jobs for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create policy "Creators can queue their own generation jobs"
on public.generation_jobs for insert to authenticated
with check (user_id = (select auth.uid()) and status = 'queued');

create table public.creations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_id uuid unique references public.generation_jobs(id) on delete set null,
  kind public.studio_creation_kind not null,
  title text not null check (char_length(title) between 1 and 120),
  prompt text not null,
  result jsonb not null default '{}'::jsonb,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, delete on public.creations to authenticated;
grant update (title, is_favorite) on public.creations to authenticated;
grant all on public.creations to service_role;
alter table public.creations enable row level security;

create index creations_user_created_idx on public.creations (user_id, created_at desc);
create index creations_created_idx on public.creations (created_at desc);

create policy "Creators and admins can view creations"
on public.creations for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create policy "Creators can update their own creations"
on public.creations for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Creators can delete their own creations"
on public.creations for delete to authenticated
using (user_id = (select auth.uid()));

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger generation_jobs_set_updated_at before update on public.generation_jobs
for each row execute function public.set_updated_at();
create trigger creations_set_updated_at before update on public.creations
for each row execute function public.set_updated_at();

create or replace function public.handle_new_studio_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Creator'), 80)
  );
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  return new;
end;
$$;

revoke execute on function public.handle_new_studio_user() from public, anon, authenticated;

create trigger on_studio_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_studio_user();