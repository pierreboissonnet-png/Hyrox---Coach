-- Export Strava (type « Hybrid Racing ») : liaison du compte Strava et séances exportées.
-- À exécuter une fois dans Supabase › SQL Editor. Jetons Strava lus uniquement par la fonction « strava ».
create table if not exists public.strava_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id bigint,
  athlete_name text,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.strava_links enable row level security;   -- aucun accès direct (jetons)

create table if not exists public.strava_exports (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id bigint,
  sport_type text,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.strava_exports enable row level security;
drop policy if exists se_read on public.strava_exports;
create policy se_read on public.strava_exports for select using (user_id = auth.uid());

-- 1.32.1 : chaque utilisateur peut saisir dans l'app sa propre application Strava (Client ID + secret),
-- ce qui évite la limite d'un athlète par application Strava. Lu uniquement par la fonction « strava ».
create table if not exists public.strava_apps (
  user_id uuid primary key references auth.users(id) on delete cascade,
  client_id text not null,
  client_secret text not null,
  updated_at timestamptz not null default now()
);
alter table public.strava_apps enable row level security;   -- aucun accès direct (secret)

-- Liaison en cours (le retour de Strava peut arriver dans Safari/Chrome, hors de l'app)
create table if not exists public.strava_pending (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  created_at timestamptz not null default now()
);
alter table public.strava_pending enable row level security;

alter table public.strava_links add column if not exists client_id text;
