-- Version 2.1 — Équipes de plus de 2 : duo (2), relais Hyrox (4) et groupe (jusqu'à 30 : Hurricane Heat,
-- marathon, semi, 10 km…). À exécuter une fois dans Supabase › SQL Editor, APRÈS v2.sql et AVANT de mettre
-- le site en ligne (sans risque si on le relance).

-- ---------- 1. Type d'équipe ----------
alter table public.teams add column if not exists kind text not null default 'duo';
alter table public.teams drop constraint if exists teams_kind_check;
alter table public.teams add constraint teams_kind_check check (kind in ('duo','relais','groupe'));

create or replace function public.team_kind(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select kind from teams where id = t), 'duo');
$$;
create or replace function public.team_max(k text) returns int
language sql immutable as $$ select case k when 'relais' then 4 when 'groupe' then 30 else 2 end; $$;

-- Créer une équipe d'un type donné (l'ancienne version à 3 paramètres est remplacée)
drop function if exists public.create_team(text, text, text);
create or replace function public.create_team(p_name text, p_division text, p_category text, p_kind text default 'duo') returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if coalesce(p_kind, 'duo') not in ('duo','relais','groupe') then raise exception 'Type d’équipe inconnu'; end if;
  insert into teams (name, division, category, created_by, kind) values (p_name, p_division, p_category, auth.uid(), coalesce(p_kind, 'duo')) returning id into t;
  insert into team_members (team_id, user_id) values (t, auth.uid());
  perform public.claim_team_sessions(t);
  return t;
end $$;
grant execute on function public.create_team(text, text, text, text) to authenticated;

-- Rejoindre avec le code : 2 membres pour un duo, 4 pour un relais, 30 pour un groupe
create or replace function public.join_team(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid; k text; n int;
begin
  select id, kind into t, k from teams where invite_code = upper(trim(p_code));
  if t is null then raise exception 'Code inconnu'; end if;
  if exists(select 1 from team_members where team_id = t and user_id = auth.uid()) then
    update team_members set left_at = null where team_id = t and user_id = auth.uid();
    return t;
  end if;
  if k = 'duo' then
    -- Un duo = deux personnes pour toujours (l'ancien partenaire ne voit jamais les séances du nouveau)
    select count(*) into n from team_members where team_id = t;
    if n >= 2 then raise exception 'Ce duo a déjà ses deux membres : créez une nouvelle équipe avec votre nouveau partenaire'; end if;
  else
    select count(*) into n from team_members where team_id = t and left_at is null;
    if n >= public.team_max(k) then raise exception '%', case k when 'relais' then 'Ce relais a déjà ses 4 membres' else 'Ce groupe est complet (30 membres)' end; end if;
  end if;
  insert into team_members (team_id, user_id) values (t, auth.uid());
  perform public.claim_team_sessions(t);
  return t;
end $$;

-- ---------- 2. Courses : format relais, course d'un groupe ----------
alter table public.races drop constraint if exists races_format_check;
alter table public.races add constraint races_format_check check (format in ('solo','duo','relais'));

-- ---------- 3. Séances à plusieurs (relais : athlètes A, B, C, D) ----------
create or replace function public.is_session_athlete(a jsonb) returns boolean
language sql stable as $$
  select exists(select 1 from jsonb_each_text(coalesce(a, '{}'::jsonb)) x where x.value = auth.uid()::text);
$$;

-- Cardio : dans un groupe, chacun ne voit que le sien (le fil montre les séances, jamais la santé)
create or replace function public.can_see_session(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from sessions s where s.id = sid and (s.owner = auth.uid() or public.is_session_athlete(s.athletes)
    or (s.team_id is not null and public.is_member(s.team_id) and public.team_kind(s.team_id) <> 'groupe')));
$$;

-- Séance de groupe : la même séance (générateur) est programmée pour chaque membre actif, qui la suit sur sa montre
create or replace function public.team_plan_session(p_team uuid, p_name text, p_date date, p_data jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare m record; n int := 0;
begin
  if not public.is_active_member(p_team) then raise exception 'Réservé aux membres de l’équipe'; end if;
  if coalesce(p_data->>'format', '') <> 'custom' then raise exception 'Séance invalide'; end if;
  for m in select tm.user_id, p.display_name from team_members tm join profiles p on p.id = tm.user_id
           where tm.team_id = p_team and tm.left_at is null loop
    insert into sessions (owner, team_id, kind, session_date, name, athletes, names, data)
    values (m.user_id, p_team, 'entrainement', p_date, left(coalesce(p_name, 'Séance de groupe'), 80),
      jsonb_build_object('A', m.user_id, 'B', null), jsonb_build_object('A', m.display_name, 'B', null),
      p_data || jsonb_build_object('byTeam', p_team, 'byUser', auth.uid()));
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.team_plan_session(uuid, text, date, jsonb) to authenticated;

-- Fil du groupe et du relais : séances récentes des membres actifs (sans cardio ni données de santé)
create or replace function public.team_feed(p_team uuid, p_days int default 28)
returns table(id uuid, user_id uuid, display_name text, name text, session_date date, kind text, data jsonb, team_id uuid)
language sql stable security definer set search_path = public as $$
  select s.id, s.owner, p.display_name, s.name, s.session_date, s.kind, s.data - 'pendingHr', s.team_id
  from sessions s join team_members tm on tm.user_id = s.owner and tm.team_id = p_team and tm.left_at is null
  join profiles p on p.id = s.owner
  where public.is_active_member(p_team) and public.team_kind(p_team) <> 'duo'
    and s.session_date between current_date - least(greatest(coalesce(p_days, 28), 1), 90) and current_date
  order by s.session_date desc, s.updated_at desc
  limit 300;
$$;
grant execute on function public.team_feed(uuid, int) to authenticated;

-- Suivi en direct : séances démarrées aujourd'hui (ou hier soir) par les membres
create or replace function public.team_live(p_team uuid)
returns table(id uuid, user_id uuid, display_name text, name text, data jsonb, athletes jsonb, names jsonb, plan jsonb, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.owner, p.display_name, s.name, s.data - 'pendingHr', s.athletes, s.names, s.plan, s.updated_at
  from sessions s join team_members tm on tm.user_id = s.owner and tm.team_id = p_team and tm.left_at is null
  join profiles p on p.id = s.owner
  where public.is_active_member(p_team) and public.team_kind(p_team) <> 'duo'
    and s.session_date >= current_date - 1 and s.data ? 'startedAt' and s.data->>'startedAt' is not null
  order by s.updated_at desc
  limit 60;
$$;
grant execute on function public.team_live(uuid) to authenticated;
