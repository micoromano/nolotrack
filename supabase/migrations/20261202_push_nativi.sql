-- Token push NATIVI dell'app mobile (guscio Capacitor):
-- FCM su Android, APNs su iOS. Le web push restano in push_subscriptions.
-- Eseguire nel SQL Editor di Supabase.

create table if not exists push_tokens_nativi (
  id uuid primary key default gen_random_uuid(),
  autista_id uuid not null references autisti(id) on delete cascade,
  token text not null,
  piattaforma text not null check (piattaforma in ('ios', 'android')),
  app text not null default 'capacitor' check (app in ('capacitor', 'expo')),
  aggiornato_il timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint push_tokens_nativi_token_key unique (token)
);

alter table push_tokens_nativi enable row level security;

drop policy if exists "push_tokens_nativi_owner" on push_tokens_nativi;
create policy "push_tokens_nativi_owner" on push_tokens_nativi
  for all to authenticated using (autista_id = auth.uid()) with check (autista_id = auth.uid());
