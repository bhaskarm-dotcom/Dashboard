-- The user's single free-text reply to the review's questions (kept as written; review_answers holds the per-question reading of it).
create table public.review_notes (
  run_id     uuid primary key references public.agent_runs(id) on delete cascade,
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  note       text not null check (char_length(note) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.review_notes enable row level security;
create policy review_notes_all on public.review_notes for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.agent_runs r where r.id = run_id and r.owner_id = (select auth.uid()) and r.project_id = review_notes.project_id));
