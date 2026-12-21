-- A WordPress site belongs to one project (one site per project). Table was empty when this ran.
alter table public.wordpress_connections
  add column project_id uuid not null references public.projects(id) on delete cascade;
create unique index wordpress_connections_project_key on public.wordpress_connections (project_id);
grant select (project_id) on public.wordpress_connections to authenticated;

drop policy wp_conn_owner_all on public.wordpress_connections;
create policy wp_conn_owner_all on public.wordpress_connections for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
