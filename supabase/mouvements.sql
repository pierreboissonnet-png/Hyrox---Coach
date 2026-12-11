-- Mouvements du poignet enregistrés par l'Apple Watch pendant les séances (détection automatique des exercices, étape 1).
-- À exécuter une fois dans Supabase › SQL Editor.
-- Fichiers : espace de stockage privé « motion », un dossier par utilisateur (motion/<user_id>/<séance>/<début>.hxm).
-- Écrits par la fonction motion-upload (clé de service) ; chacun ne peut lire que les siens.

insert into storage.buckets (id, name, public) values ('motion', 'motion', false) on conflict (id) do nothing;

drop policy if exists motion_read_own on storage.objects;
create policy motion_read_own on storage.objects for select
  using (bucket_id = 'motion' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists motion_delete_own on storage.objects;
create policy motion_delete_own on storage.objects for delete
  using (bucket_id = 'motion' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.motion_recordings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  start_ms bigint not null,          -- heure de la 1re mesure (ms depuis 1970), pour l'aligner sur les temps pointés
  samples int,                       -- nombre de mesures (50 par seconde)
  bytes int,
  path text not null,                -- chemin dans le stockage « motion »
  created_at timestamptz not null default now(),
  unique (session_id, user_id, start_ms)
);
alter table public.motion_recordings enable row level security;
drop policy if exists mr_read on public.motion_recordings;
create policy mr_read on public.motion_recordings for select using (user_id = auth.uid());
drop policy if exists mr_delete on public.motion_recordings;
create policy mr_delete on public.motion_recordings for delete using (user_id = auth.uid());
