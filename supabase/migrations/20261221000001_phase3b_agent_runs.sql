-- Phase 3b: one row per agent run. Owner-only RLS; the web app writes with the user's JWT (no service role).
create table public.agent_runs (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id  uuid not null references public.projects(id) on delete cascade,
  agent       text not null check (agent in ('design_review')),
  status      text not null default 'running' check (status in ('running','succeeded','failed')),
  output      text check (char_length(output) <= 200000),
  error_code  text check (char_length(error_code) <= 60),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index agent_runs_project_idx on public.agent_runs (project_id, created_at desc);
alter table public.agent_runs enable row level security;
create policy agent_runs_select on public.agent_runs for select to authenticated
  using (owner_id = (select auth.uid()));
create policy agent_runs_insert on public.agent_runs for insert to authenticated
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy agent_runs_update on public.agent_runs for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke update on public.agent_runs from authenticated, anon;
grant update (status, output, error_code, finished_at) on public.agent_runs to authenticated;
