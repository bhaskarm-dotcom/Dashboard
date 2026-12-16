-- Phase 1: profiles, projects, project_files, project_events, storage bucket, stats view.
-- Every table: RLS on, owner-only policies. No service-role access is needed by the web app.

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- profiles ----------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  display_name text,
  role         text not null default 'user' check (role in ('user','admin')),
  created_at   timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- users may change only display_name; role is not user-writable
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)));
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- projects ----------
create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  input_type  text not null check (input_type in ('figma_url','figma_file','pdf','image')),
  figma_url   text check (figma_url is null or figma_url ~ '^https://([a-z0-9-]+\.)?figma\.com/'),
  status      text not null default 'draft'
              check (status in ('draft','in_progress','awaiting_approval','completed','failed','archived')),
  pages_generated integer not null default 0 check (pages_generated >= 0),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (input_type <> 'figma_url' or figma_url is not null)
);
create index projects_owner_idx on public.projects (owner_id, created_at desc);
create index projects_owner_status_idx on public.projects (owner_id, status);
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
alter table public.projects enable row level security;
create policy projects_owner_all on public.projects for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- ---------- project_files ----------
create table public.project_files (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) between 1 and 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  kind         text not null default 'design' check (kind in ('design','asset','export')),
  created_at   timestamptz not null default now()
);
create index project_files_project_idx on public.project_files (project_id);
create index project_files_owner_idx on public.project_files (owner_id);
alter table public.project_files enable row level security;
create policy project_files_owner_all on public.project_files for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))
    and storage_path like (select auth.uid())::text || '/' || project_id::text || '/%');

-- ---------- project_events ----------
create table public.project_events (
  id         bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type       text not null check (char_length(type) between 1 and 60),
  message    text not null check (char_length(message) <= 1000),
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index project_events_project_idx on public.project_events (project_id, created_at desc);
create index project_events_owner_idx on public.project_events (owner_id, created_at desc);
alter table public.project_events enable row level security;
-- append-only for users: select + insert, no update/delete
create policy project_events_select on public.project_events for select to authenticated
  using (owner_id = (select auth.uid()));
create policy project_events_insert on public.project_events for insert to authenticated
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

-- ---------- dashboard stats (real data, caller's own rows via RLS) ----------
create view public.project_stats with (security_invoker = true) as
select
  count(*) filter (where status <> 'archived')                      as total_projects,
  count(*) filter (where status in ('in_progress','awaiting_approval')) as in_progress,
  count(*) filter (where status = 'completed')                       as completed,
  count(*) filter (where status = 'failed')                          as failed,
  coalesce(sum(pages_generated) filter (where status <> 'archived'), 0) as pages_generated
from public.projects;
grant select on public.project_stats to authenticated;

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 52428800,
  array['image/png','image/jpeg','image/webp','application/pdf','application/octet-stream','application/zip'])
on conflict (id) do nothing;

-- objects live at {user_id}/{project_id}/{file}; first folder must be the caller
create policy project_files_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy project_files_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy project_files_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
