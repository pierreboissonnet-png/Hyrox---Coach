-- Version 2 (2.0.0) — À exécuter une fois dans Supabase › SQL Editor, AVANT de mettre en ligne le site
-- (sans risque si on le relance). Contient :
--   1. Formats de course (course à pied, trail, Spartan dont Hurricane Heat…)
--   2. Ton du coach (de bienveillant à sergent-chef)
--   3. Amis : code ami à partager, liste d'amis, amitié automatique entre membres d'un même duo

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
