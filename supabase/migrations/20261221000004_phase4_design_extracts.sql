-- Phase 4a: normalised design data (design-data/v1) per project; newest row is current. Owner-only RLS.
create table public.design_extracts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  data       jsonb not null check (pg_column_size(data) <= 8000000),
  created_at timestamptz not null default now()
);
create index design_extracts_project_idx on public.design_extracts (project_id, created_at desc);
alter table public.design_extracts enable row level security;
create policy design_extracts_select on public.design_extracts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy design_extracts_insert on public.design_extracts for insert to authenticated
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy design_extracts_delete on public.design_extracts for delete to authenticated
  using (owner_id = (select auth.uid()));
