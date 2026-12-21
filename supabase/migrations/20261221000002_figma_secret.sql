-- Allow a per-user Figma OAuth token (stored encrypted like the OpenRouter key).
alter table public.provider_secrets drop constraint provider_secrets_provider_check;
alter table public.provider_secrets add constraint provider_secrets_provider_check check (provider in ('openrouter','figma'));
