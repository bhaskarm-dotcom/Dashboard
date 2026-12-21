-- Answers to the questions (Q-NN) Agent 1 raises. A blank answer means "use the default action".
create table public.review_answers (
  run_id         uuid not null references public.agent_runs(id) on delete cascade,
  question_id    text not null check (question_id ~ '^Q-[0-9]{1,3}$'),
  owner_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id     uuid not null references public.projects(id) on delete cascade,
  question       text not null check (char_length(question) <= 2000),
  default_action text check (char_length(default_action) <= 1000),
  answer         text check (char_length(answer) <= 2000),
  updated_at     timestamptz not null default now(),
  primary key (run_id, question_id)
);
alter table public.review_answers enable row level security;
create policy review_answers_all on public.review_answers for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.agent_runs r where r.id = run_id and r.owner_id = (select auth.uid()) and r.project_id = review_answers.project_id));
