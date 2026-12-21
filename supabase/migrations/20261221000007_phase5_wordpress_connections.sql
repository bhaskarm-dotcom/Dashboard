-- Phase 5a: WordPress connections. The app password + bridge secret are sealed app-side (AES-256-GCM, AAD = owner:wp:id).
-- Users can never SELECT ciphertext; the server reads it through get_wp_connection_secret() (own rows only).
create table public.wordpress_connections (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label           text not null check (char_length(label) between 1 and 80),
  site_url        text not null check (site_url ~ '^https?://' and char_length(site_url) <= 300),
  username        text not null check (char_length(username) between 1 and 120),
  ciphertext      text not null check (char_length(ciphertext) between 1 and 4000),
  is_production   boolean not null default false,
  last_status     jsonb,
  last_checked_at timestamptz,
  created_at      timestamptz not null default now()
);
create index wordpress_connections_owner_idx on public.wordpress_connections (owner_id, created_at desc);
alter table public.wordpress_connections enable row level security;
create policy wp_conn_owner_all on public.wordpress_connections for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke select on public.wordpress_connections from authenticated, anon;
grant select (id, owner_id, label, site_url, username, is_production, last_status, last_checked_at, created_at) on public.wordpress_connections to authenticated;
revoke update on public.wordpress_connections from authenticated, anon;
grant update (label, is_production, last_status, last_checked_at) on public.wordpress_connections to authenticated;

create or replace function public.get_wp_connection_secret(p_id uuid) returns table (site_url text, username text, ciphertext text)
language sql security definer set search_path = '' stable as $$
  select c.site_url, c.username, c.ciphertext from public.wordpress_connections c
  where c.id = p_id and c.owner_id = (select auth.uid());
$$;
revoke execute on function public.get_wp_connection_secret(uuid) from public, anon;
grant execute on function public.get_wp_connection_secret(uuid) to authenticated;
