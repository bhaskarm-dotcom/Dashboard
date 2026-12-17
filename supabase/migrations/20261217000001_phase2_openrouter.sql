-- Phase 2: OpenRouter key (encrypted app-side), model configuration, usage log. RLS owner-only everywhere.

-- ---------- provider_secrets ----------
-- ciphertext is AES-256-GCM sealed with a server-only key (APP_ENCRYPTION_KEY); the browser never has it.
-- Users may not read the ciphertext column at all; the server reads it through get_provider_secret().
create table public.provider_secrets (
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider   text not null check (provider in ('openrouter')),
  ciphertext text not null check (char_length(ciphertext) between 1 and 4000),
  last4      text not null check (char_length(last4) = 4),
  updated_at timestamptz not null default now(),
  primary key (owner_id, provider)
);
alter table public.provider_secrets enable row level security;
create policy provider_secrets_owner_all on public.provider_secrets for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke select on public.provider_secrets from authenticated, anon;
grant select (owner_id, provider, last4, updated_at) on public.provider_secrets to authenticated;
revoke update on public.provider_secrets from authenticated, anon;
grant update (owner_id, provider, ciphertext, last4, updated_at) on public.provider_secrets to authenticated; -- key replacement

create or replace function public.get_provider_secret(p_provider text) returns text
language sql security definer set search_path = '' stable as $$
  select ciphertext from public.provider_secrets
  where owner_id = (select auth.uid()) and provider = p_provider;
$$;
revoke execute on function public.get_provider_secret(text) from public, anon;
grant execute on function public.get_provider_secret(text) to authenticated;

-- ---------- model_configurations ----------
-- scope 'default' or an agent key; one row per (owner, scope)
create table public.model_configurations (
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scope        text not null check (scope in ('default','design_data','xd_design_data','design_review','global_setup',
                 'page_build','animation','qa_review','issue_triage','resolution')),
  model        text not null check (char_length(model) between 1 and 200),
  fallback_model text check (fallback_model is null or char_length(fallback_model) between 1 and 200),
  temperature  numeric(3,2) not null default 0.2 check (temperature between 0 and 2),
  max_tokens   integer not null default 8192 check (max_tokens between 1 and 200000),
  timeout_ms   integer not null default 120000 check (timeout_ms between 5000 and 600000),
  max_retries  integer not null default 2 check (max_retries between 0 and 5),
  updated_at   timestamptz not null default now(),
  primary key (owner_id, scope)
);
alter table public.model_configurations enable row level security;
create policy model_configurations_owner_all on public.model_configurations for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- ---------- model_usage ----------
-- One row per model call. Metadata only: no prompts, responses or keys are stored.
create table public.model_usage (
  id                bigint generated always as identity primary key,
  owner_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id        uuid references public.projects(id) on delete set null,
  agent             text not null check (char_length(agent) <= 40),
  model             text not null check (char_length(model) <= 200),
  status            text not null check (status in ('ok','error')),
  error_code        text check (char_length(error_code) <= 60),
  prompt_tokens     integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  cost_usd          numeric(12,6) not null default 0 check (cost_usd >= 0),
  latency_ms        integer not null default 0 check (latency_ms >= 0),
  attempts          integer not null default 1 check (attempts >= 1),
  used_fallback     boolean not null default false,
  created_at        timestamptz not null default now()
);
create index model_usage_owner_idx on public.model_usage (owner_id, created_at desc);
alter table public.model_usage enable row level security;
create policy model_usage_select on public.model_usage for select to authenticated
  using (owner_id = (select auth.uid()));
create policy model_usage_insert on public.model_usage for insert to authenticated
  with check (owner_id = (select auth.uid())
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))));

create view public.model_usage_summary with (security_invoker = true) as
select model,
       count(*)                                  as calls,
       count(*) filter (where status = 'error')  as errors,
       coalesce(sum(prompt_tokens), 0)::bigint     as prompt_tokens,
       coalesce(sum(completion_tokens), 0)::bigint as completion_tokens,
       coalesce(sum(cost_usd), 0)                  as cost_usd
from public.model_usage
group by model;
grant select on public.model_usage_summary to authenticated;

-- anon gets nothing (applied as a follow-up migration on the live project)
revoke all on public.provider_secrets, public.model_configurations, public.model_usage, public.model_usage_summary from anon;
revoke all on function public.get_provider_secret(text) from anon;
