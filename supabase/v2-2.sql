-- Version 2.2 — À exécuter une fois dans Supabase › SQL Editor, après v2-1-equipes.sql (sans risque si on le relance).
--   1. Course personnalisée : format détaillé (épreuves, comme une séance)
--   2. Classements entre amis : records par atelier et activité du mois

-- ---------- 1. Course personnalisée ----------
alter table public.races add column if not exists blocks jsonb;

-- ---------- 2. Classements entre amis ----------
-- Chaque athlète publie ses propres records (calculés par l'app) ; ses amis peuvent les lire, personne d'autre.
create table if not exists public.records (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  key text not null,                 -- 'st:ski', 'run:1km', 'hyrox:total', 'mois:2026-12:n', 'mois:2026-12:min'
  value numeric not null,
  info text not null default '',     -- ex. « en duo », date du record
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.records enable row level security;
drop policy if exists rec_read on public.records;
create policy rec_read on public.records for select using (user_id = auth.uid() or public.is_friend(user_id));
drop policy if exists rec_write on public.records;
create policy rec_write on public.records for all using (user_id = auth.uid()) with check (user_id = auth.uid());
