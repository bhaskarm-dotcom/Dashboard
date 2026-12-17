-- Skills ship with the app (bundled, read from the repo); user import/versioning was removed before use.
drop policy if exists skill_packages_admin_select on storage.objects;
drop policy if exists skill_packages_admin_insert on storage.objects;
-- the empty 'skill-packages' bucket remains (Supabase blocks deleting buckets via SQL); it has no policies, so it is unusable.
drop function if exists public.import_skill_version(text, text, text, jsonb);
drop function if exists public.activate_skill_version(uuid);
drop table if exists public.skill_files;
drop table if exists public.skill_versions;
-- public.is_admin() is kept for later admin-only features.
