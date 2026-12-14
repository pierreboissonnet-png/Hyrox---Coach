-- Mode spectateur : suivi en direct d'une course par un lien (sans compte), encouragements et tchat.
-- À exécuter une fois dans Supabase › SQL Editor (après montre-live.sql et montre-live-pointeur.sql).
-- Les spectateurs passent uniquement par la fonction « spectate » (clé de service, jeton du lien) ;
-- les athlètes et membres du duo lisent ici avec leur compte.

-- Séance terminée ? (dernier temps pointé pour un Hyrox, toutes les étapes faites pour une séance spécifique)
create or replace function public.session_done(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
    when s.data->>'format' = 'custom' then (s.data->>'startedAt') is not null
      and jsonb_array_length(coalesce(s.data->'steps', '[]'::jsonb)) > 0
      and not exists (select 1 from jsonb_array_elements(coalesce(s.data->'steps', '[]'::jsonb)) x where x->>'e' is null)
    else jsonb_typeof(s.data->'cp') = 'array' and jsonb_array_length(s.data->'cp') > 0 and (s.data->'cp'->>-1) is not null
  end from sessions s where s.id = sid), false);
$$;

-- Lien de suivi d'une séance (un par séance) et réglages choisis par l'athlète
create table if not exists public.spectate (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  token text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked boolean not null default false,
  opts jsonb not null default '{"hr": true, "plan": true, "enc": true, "chat": true}'
);
alter table public.spectate enable row level security;
drop policy if exists sp_rw on public.spectate;
create policy sp_rw on public.spectate for all using (public.can_point_session(session_id)) with check (public.can_point_session(session_id));

-- Encouragements (kind = 'enc') et messages du tchat (kind = 'chat')
create table if not exists public.spectate_msgs (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  kind text not null check (kind in ('enc', 'chat')),
  viewer text not null,              -- identifiant anonyme de l'appareil du spectateur
  name text not null,                -- prénom saisi par le spectateur
  body text,
  media text,                        -- chemin dans le stockage « spectate » (photo ou vidéo du tchat)
  media_type text check (media_type in ('image', 'video')),
  to_slot text check (to_slot in ('A', 'B', 'AB')),   -- destinataire d'un encouragement
  race_s int,                        -- temps de course au moment de l'envoi (s)
  seg text,                          -- segment en cours au moment de l'envoi
  shown jsonb not null default '{}', -- { "A": heure, "B": heure } : affiché sur la montre
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists spectate_msgs_session on public.spectate_msgs (session_id, id);
alter table public.spectate_msgs enable row level security;
-- Athlètes : encouragements à tout moment ; tchat seulement une fois la course terminée
drop policy if exists spm_read on public.spectate_msgs;
create policy spm_read on public.spectate_msgs for select
  using (public.can_point_session(session_id) and (kind = 'enc' or public.session_done(session_id)));
drop policy if exists spm_hide on public.spectate_msgs;
create policy spm_hide on public.spectate_msgs for update
  using (public.can_point_session(session_id)) with check (public.can_point_session(session_id));

-- Spectateurs présents (compteur « 3 spectateurs »)
create table if not exists public.spectate_viewers (
  session_id uuid not null references public.sessions(id) on delete cascade,
  viewer text not null,
  name text,
  seen_at timestamptz not null default now(),
  primary key (session_id, viewer)
);
alter table public.spectate_viewers enable row level security;
drop policy if exists spv_read on public.spectate_viewers;
create policy spv_read on public.spectate_viewers for select using (public.can_point_session(session_id));

-- Encouragements vus sur la montre (appelé par watch-live)
create or replace function public.spectate_seen(sid uuid, ids bigint[], slot text) returns void
language sql security definer set search_path = public as $$
  update spectate_msgs set shown = shown || jsonb_build_object(slot, now())
  where session_id = sid and id = any(ids) and kind = 'enc' and not (shown ? slot);
$$;
revoke execute on function public.spectate_seen(uuid, bigint[], text) from public, anon, authenticated;

-- Photos et vidéos du tchat : stockage privé « spectate », un dossier par séance (spectate/<séance>/<fichier>)
-- Envoi par lien signé (fonction spectate) ; les athlètes lisent après la course ; 50 Mo par fichier.
insert into storage.buckets (id, name, public, file_size_limit) values ('spectate', 'spectate', false, 52428800)
  on conflict (id) do update set file_size_limit = excluded.file_size_limit;
drop policy if exists spectate_read_athletes on storage.objects;
create or replace function public.spectate_obj_ok(path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text := split_part(path, '/', 1);
begin
  if f !~ '^[0-9a-f-]{36}$' then return false; end if;
  return public.can_point_session(f::uuid) and public.session_done(f::uuid);
end $$;
create policy spectate_read_athletes on storage.objects for select
  using (bucket_id = 'spectate' and public.spectate_obj_ok(name));

-- Temps réel pour l'app (encouragements reçus)
do $$ begin
  alter publication supabase_realtime add table public.spectate_msgs;
exception when others then null; end $$;
