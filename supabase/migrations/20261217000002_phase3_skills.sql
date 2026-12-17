-- Phase 3a: skill packages. Shared (readable by every signed-in user), written only by admins through
-- security-definer functions, so there are no insert/update/delete policies and imported versions are immutable.

create or replace function public.is_admin() returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create table public.skill_versions (
  id          uuid primary key default gen_random_uuid(),
  skill_name  text not null check (skill_name ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  version     integer not null check (version >= 1),
  sha256      text not null check (sha256 ~ '^[0-9a-f]{64}$'),   -- of the original .skill file
  zip_path    text not null,                                       -- original kept in the skill-packages bucket
  status      text not null default 'inactive' check (status in ('inactive','active')),
  uploaded_by uuid not null references auth.users(id),
  file_count  integer not null check (file_count > 0),
  total_bytes bigint not null check (total_bytes >= 0),
  created_at  timestamptz not null default now(),
  unique (skill_name, version),
  unique (skill_name, sha256)
);
create unique index skill_versions_one_active on public.skill_versions (skill_name) where status = 'active';

create table public.skill_files (
  version_id uuid not null references public.skill_versions(id) on delete cascade,
  path       text not null check (char_length(path) between 1 and 200),
  kind       text not null check (kind in ('skill','agent','template','reference','tool','other')),
  content    text not null,                 -- stored inert; tool scripts are never executed
  size_bytes integer not null check (size_bytes >= 0),
  sha256     text not null,
  primary key (version_id, path)
);

alter table public.skill_versions enable row level security;
alter table public.skill_files enable row level security;
create policy skill_versions_read on public.skill_versions for select to authenticated using (true);
create policy skill_files_read on public.skill_files for select to authenticated using (true);
revoke all on public.skill_versions, public.skill_files from anon;
revoke insert, update, delete on public.skill_versions, public.skill_files from authenticated;

create or replace function public.import_skill_version(p_skill_name text, p_sha256 text, p_zip_path text, p_files jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_ver integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.skill_versions where skill_name = p_skill_name and sha256 = p_sha256) then
    raise exception 'duplicate' using errcode = '23505';
  end if;
  select coalesce(max(version), 0) + 1 into v_ver from public.skill_versions where skill_name = p_skill_name;
  insert into public.skill_versions (skill_name, version, sha256, zip_path, uploaded_by, file_count, total_bytes)
  select p_skill_name, v_ver, p_sha256, p_zip_path, (select auth.uid()), jsonb_array_length(p_files),
         coalesce(sum((f->>'size')::bigint), 0)
  from jsonb_array_elements(p_files) f
  returning id into v_id;
  insert into public.skill_files (version_id, path, kind, content, size_bytes, sha256)
  select v_id, f->>'path', f->>'kind', f->>'content', (f->>'size')::integer, f->>'sha256'
  from jsonb_array_elements(p_files) f;
  return v_id;
end $$;

create or replace function public.activate_skill_version(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select skill_name into v_name from public.skill_versions where id = p_id;
  if v_name is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.skill_versions set status = 'inactive' where skill_name = v_name and status = 'active';
  update public.skill_versions set status = 'active' where id = p_id;
end $$;

revoke execute on function public.import_skill_version(text, text, text, jsonb), public.activate_skill_version(uuid) from public, anon;
grant execute on function public.import_skill_version(text, text, text, jsonb), public.activate_skill_version(uuid) to authenticated;

-- original packages: private bucket, admin only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('skill-packages', 'skill-packages', false, 5242880, array['application/zip','application/octet-stream'])
on conflict (id) do nothing;
create policy skill_packages_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'skill-packages' and public.is_admin());
create policy skill_packages_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'skill-packages' and public.is_admin());
