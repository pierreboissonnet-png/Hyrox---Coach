-- Version 2 (2.0.0) — À exécuter une fois dans Supabase › SQL Editor, AVANT de mettre en ligne le site
-- (sans risque si on le relance). Contient :
--   1. Formats de course (course à pied, trail, Spartan dont Hurricane Heat…)
--   2. Ton du coach (de bienveillant à sergent-chef)
--   3. Amis : code ami à partager, liste d'amis, amitié automatique entre membres d'un même duo
--   4. Défis entre amis et clubs
--   5. Mode coach

-- ---------- 1. Formats de course ----------
alter table public.races add column if not exists sport text not null default 'hyrox';
alter table public.races add column if not exists variant text;
alter table public.races add column if not exists km numeric(6,1);
alter table public.races add column if not exists dplus int;
alter table public.races drop constraint if exists races_sport_check;
alter table public.races add constraint races_sport_check check (sport in ('hyrox','run','trail','ocr','fitness','libre'));

-- ---------- 2. Ton du coach ----------
alter table public.profiles add column if not exists coach_tone text not null default 'classique';
alter table public.profiles drop constraint if exists profiles_coach_tone_check;
alter table public.profiles add constraint profiles_coach_tone_check check (coach_tone in ('bienveillant','classique','motivant','exigeant','sergent'));

-- ---------- 3. Amis ----------

create table if not exists public.friend_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text unique not null,
  created_at timestamptz not null default now()
);
alter table public.friend_codes enable row level security;
drop policy if exists fc_read on public.friend_codes;
create policy fc_read on public.friend_codes for select using (user_id = auth.uid());

create table if not exists public.friendships (
  a uuid not null references auth.users(id) on delete cascade,
  b uuid not null references auth.users(id) on delete cascade,
  via text not null default 'code' check (via in ('code','duo')),
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table public.friendships enable row level security;
drop policy if exists fr_read on public.friendships;
create policy fr_read on public.friendships for select using (auth.uid() in (a, b));
drop policy if exists fr_del on public.friendships;
create policy fr_del on public.friendships for delete using (auth.uid() in (a, b));

-- Amis : peut lire le profil de l'autre (prénom, niveau de base) comme pour un partenaire de duo
create or replace function public.is_friend(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from friendships where (a = auth.uid() and b = u) or (b = auth.uid() and a = u));
$$;
drop policy if exists p_read_friend on public.profiles;
create policy p_read_friend on public.profiles for select using (public.is_friend(id));

-- Lien d'amitié (ordre a < b), sans doublon ; un lien « duo » prime sur un lien « code »
create or replace function public.befriend(x uuid, y uuid, p_via text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if x is null or y is null or x = y then return; end if;
  insert into friendships (a, b, via) values (least(x, y), greatest(x, y), p_via)
  on conflict (a, b) do update set via = case when excluded.via = 'duo' then 'duo' else friendships.via end;
end $$;
revoke all on function public.befriend(uuid, uuid, text) from public, anon, authenticated;

-- Mon code ami (créé à la première demande) : HX- + 4 caractères faciles à dicter
create or replace function public.my_friend_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select code into c from friend_codes where user_id = auth.uid();
  if c is not null then return c; end if;
  loop
    c := 'HX-';
    for i in 1..4 loop c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    begin
      insert into friend_codes (user_id, code) values (auth.uid(), c);
      return c;
    exception when unique_violation then
      -- code déjà pris (ou ligne créée entre-temps) : on recommence
      select code into c from friend_codes where user_id = auth.uid();
      if c is not null then return c; end if;
    end;
  end loop;
end $$;
grant execute on function public.my_friend_code() to authenticated;

-- Ajouter un ami avec son code ; renvoie son prénom
create or replace function public.add_friend(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid; n text; k text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  k := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if k <> '' and left(k, 3) <> 'HX-' then k := 'HX-' || regexp_replace(k, '^HX', ''); end if;
  select user_id into u from friend_codes where code = k;
  if u is null then raise exception 'Code ami inconnu'; end if;
  if u = auth.uid() then raise exception 'C’est votre propre code'; end if;
  perform public.befriend(auth.uid(), u, 'code');
  select display_name into n from profiles where id = u;
  return coalesce(n, 'Nouvel ami');
end $$;
grant execute on function public.add_friend(text) to authenticated;

-- Ma liste d'amis (prénom, origine du lien, duo en commun)
create or replace function public.list_friends() returns table(id uuid, display_name text, via text, since timestamptz, duo text)
language sql stable security definer set search_path = public as $$
  select o.id, p.display_name, f.via, f.created_at,
    (select t.name from team_members m1 join team_members m2 on m1.team_id = m2.team_id join teams t on t.id = m1.team_id
      where m1.user_id = auth.uid() and m2.user_id = o.id order by t.created_at desc limit 1)
  from friendships f
  cross join lateral (select case when f.a = auth.uid() then f.b else f.a end as id) o
  join profiles p on p.id = o.id
  where auth.uid() in (f.a, f.b)
  order by f.via desc, p.display_name;
$$;
grant execute on function public.list_friends() to authenticated;

-- Rejoindre un duo rend amis automatiquement
create or replace function public.friends_on_join() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  for o in select user_id from team_members where team_id = new.team_id and user_id <> new.user_id loop
    perform public.befriend(new.user_id, o, 'duo');
  end loop;
  return new;
end $$;
drop trigger if exists team_members_friends on public.team_members;
create trigger team_members_friends after insert on public.team_members
  for each row execute function public.friends_on_join();

-- Duos existants : leurs membres deviennent amis
insert into public.friendships (a, b, via)
select distinct least(m1.user_id, m2.user_id), greatest(m1.user_id, m2.user_id), 'duo'
from public.team_members m1 join public.team_members m2 on m1.team_id = m2.team_id and m1.user_id < m2.user_id
on conflict (a, b) do update set via = 'duo';

-- ---------- 4. Défis entre amis (et clubs) ----------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'libre' check (kind in ('seances','km','reps','libre')),
  unit text not null default '',
  target numeric,
  starts date not null default current_date,
  ends date not null,
  code text unique not null default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.challenge_members (
  challenge_id uuid references public.challenges(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create table if not exists public.challenge_log (
  id bigint generated always as identity primary key,
  challenge_id uuid references public.challenges(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  amount numeric not null,
  note text default '',
  created_at timestamptz not null default now()
);
alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;
alter table public.challenge_log enable row level security;
create or replace function public.in_challenge(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from challenge_members where challenge_id = c and user_id = auth.uid());
$$;
drop policy if exists ch_read on public.challenges;
create policy ch_read on public.challenges for select using (public.in_challenge(id) or created_by = auth.uid());
drop policy if exists chm_read on public.challenge_members;
create policy chm_read on public.challenge_members for select using (public.in_challenge(challenge_id));
drop policy if exists chm_del on public.challenge_members;
create policy chm_del on public.challenge_members for delete using (user_id = auth.uid());
drop policy if exists chl_read on public.challenge_log;
create policy chl_read on public.challenge_log for select using (public.in_challenge(challenge_id));
drop policy if exists chl_ins on public.challenge_log;
create policy chl_ins on public.challenge_log for insert with check (user_id = auth.uid() and public.in_challenge(challenge_id));
drop policy if exists chl_del on public.challenge_log;
create policy chl_del on public.challenge_log for delete using (user_id = auth.uid());

create or replace function public.create_challenge(p_title text, p_kind text, p_unit text, p_target numeric, p_starts date, p_ends date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  insert into challenges (title, kind, unit, target, starts, ends, created_by) values (left(p_title, 80), p_kind, left(coalesce(p_unit, ''), 20), p_target, coalesce(p_starts, current_date), p_ends, auth.uid()) returning id into c;
  insert into challenge_members (challenge_id, user_id) values (c, auth.uid());
  return c;
end $$;
grant execute on function public.create_challenge(text, text, text, numeric, date, date) to authenticated;

create or replace function public.join_challenge(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select id into c from challenges where code = upper(trim(p_code));
  if c is null then raise exception 'Code de défi inconnu'; end if;
  insert into challenge_members (challenge_id, user_id) values (c, auth.uid()) on conflict do nothing;
  return c;
end $$;
grant execute on function public.join_challenge(text) to authenticated;

-- Inviter un ami dans un défi (il apparaît directement dans le classement)
create or replace function public.invite_to_challenge(p_challenge uuid, p_friend uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.in_challenge(p_challenge) then raise exception 'Défi introuvable'; end if;
  if not public.is_friend(p_friend) then raise exception 'Seuls vos amis peuvent être invités'; end if;
  insert into challenge_members (challenge_id, user_id) values (p_challenge, p_friend) on conflict do nothing;
end $$;
grant execute on function public.invite_to_challenge(uuid, uuid) to authenticated;

-- Classement : séances comptées automatiquement (kind = seances), sinon somme des ajouts de chacun
create or replace function public.challenge_board(p_challenge uuid) returns table(user_id uuid, display_name text, total numeric)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.display_name,
    case when c.kind = 'seances' then (select count(*)::numeric from sessions s where s.session_date between c.starts and c.ends
        and (s.athletes->>'A' = m.user_id::text or s.athletes->>'B' = m.user_id::text)
        and (s.data->>'startedAt' is not null or s.data->>'format' is distinct from 'custom'))
      else coalesce((select sum(l.amount) from challenge_log l where l.challenge_id = c.id and l.user_id = m.user_id), 0) end
  from challenges c join challenge_members m on m.challenge_id = c.id join profiles p on p.id = m.user_id
  where c.id = p_challenge and public.in_challenge(p_challenge)
  order by 3 desc;
$$;
grant execute on function public.challenge_board(uuid) to authenticated;

-- ---------- 5. Mode coach ----------
-- L'athlète choisit son coach avec le code ami du coach ; le coach voit ses séances et ses courses
-- (pas ses données de santé) et peut lui programmer des séances.
create table if not exists public.coach_links (
  coach uuid references auth.users(id) on delete cascade,
  athlete uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coach, athlete),
  check (coach <> athlete)
);
alter table public.coach_links enable row level security;
drop policy if exists cl_read on public.coach_links;
create policy cl_read on public.coach_links for select using (auth.uid() in (coach, athlete));
drop policy if exists cl_del on public.coach_links;
create policy cl_del on public.coach_links for delete using (auth.uid() in (coach, athlete));

create or replace function public.coach_of(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from coach_links where coach = auth.uid() and athlete = u);
$$;
-- Lecture par fonctions dédiées (et pas par une règle de table) : les séances des athlètes n'apparaissent pas
-- dans l'historique et les statistiques du coach
drop policy if exists s_read_coach on public.sessions;
drop policy if exists r_read_coach on public.races;
create or replace function public.coach_sessions(p_athlete uuid) returns setof public.sessions
language sql stable security definer set search_path = public as $$
  select * from sessions where public.coach_of(p_athlete)
    and (owner = p_athlete or athletes->>'A' = p_athlete::text or athletes->>'B' = p_athlete::text)
  order by session_date desc limit 40;
$$;
grant execute on function public.coach_sessions(uuid) to authenticated;
create or replace function public.coach_races(p_athlete uuid) returns setof public.races
language sql stable security definer set search_path = public as $$
  select * from races where public.coach_of(p_athlete) and user_id = p_athlete order by race_date;
$$;
grant execute on function public.coach_races(uuid) to authenticated;
drop policy if exists p_read_coach on public.profiles;
create policy p_read_coach on public.profiles for select using (public.coach_of(id));

create or replace function public.set_coach(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid; n text; k text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  k := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if k <> '' and left(k, 3) <> 'HX-' then k := 'HX-' || regexp_replace(k, '^HX', ''); end if;
  select user_id into u from friend_codes where code = k;
  if u is null then raise exception 'Code inconnu : demandez à votre coach son code ami (onglet Social)'; end if;
  if u = auth.uid() then raise exception 'C’est votre propre code'; end if;
  insert into coach_links (coach, athlete) values (u, auth.uid()) on conflict do nothing;
  perform public.befriend(auth.uid(), u, 'code');
  select display_name into n from profiles where id = u;
  return coalesce(n, 'Coach');
end $$;
grant execute on function public.set_coach(text) to authenticated;

create or replace function public.my_coaching() returns table(id uuid, display_name text, role text, since timestamptz)
language sql stable security definer set search_path = public as $$
  select l.coach, p.display_name, 'coach', l.created_at from coach_links l join profiles p on p.id = l.coach where l.athlete = auth.uid()
  union all
  select l.athlete, p.display_name, 'athlete', l.created_at from coach_links l join profiles p on p.id = l.athlete where l.coach = auth.uid()
  order by 2;
$$;
grant execute on function public.my_coaching() to authenticated;

-- Le coach programme une séance (séance personnalisée prévue) dans le plan de son athlète
create or replace function public.coach_plan_session(p_athlete uuid, p_name text, p_date date, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid; n text;
begin
  if not public.coach_of(p_athlete) then raise exception 'Vous n’êtes pas le coach de cet athlète'; end if;
  if coalesce(p_data->>'format', '') <> 'custom' then raise exception 'Séance invalide'; end if;
  select display_name into n from profiles where id = p_athlete;
  insert into sessions (owner, team_id, kind, session_date, name, athletes, names, data)
  values (p_athlete, null, 'entrainement', p_date, left(coalesce(p_name, 'Séance du coach'), 80), jsonb_build_object('A', p_athlete, 'B', null), jsonb_build_object('A', n, 'B', null), p_data || jsonb_build_object('byCoach', auth.uid()))
  returning id into s;
  return s;
end $$;
grant execute on function public.coach_plan_session(uuid, text, date, jsonb) to authenticated;
