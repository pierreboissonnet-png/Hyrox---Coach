-- Montre Garmin (app Connect IQ) : liaison au compte par un code à 6 chiffres affiché sur la montre.
-- À exécuter une fois dans Supabase › SQL Editor.
-- 1. La montre demande un code à la fonction watch-live (op « garmin-pair », sans jeton).
-- 2. Dans l'app (Réglages › Montre Garmin), l'utilisateur saisit le code : l'app crée un jeton personnel
--    (comme pour l'iPhone) et le confie à la ligne du code via garmin_claim.
-- 3. La montre redemande : elle reçoit le jeton une seule fois, la ligne est effacée.
create table if not exists public.garmin_pairs (
  device text primary key,              -- identifiant aléatoire de la montre
  code text not null unique,            -- code à 6 chiffres affiché sur la montre
  user_id uuid references auth.users(id) on delete cascade,
  token text,                           -- jeton remis à la montre (une fois), puis ligne effacée
  created_at timestamptz not null default now()
);
alter table public.garmin_pairs enable row level security;   -- aucun accès direct : fonction watch-live et garmin_claim seulement

create or replace function public.garmin_claim(p_code text, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or p_token is null or length(p_token) < 20 then return false; end if;
  update garmin_pairs set token = p_token, user_id = auth.uid()
   where code = regexp_replace(p_code, '\D', '', 'g') and token is null and created_at > now() - interval '15 minutes';
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.garmin_claim(text, text) from public, anon;
grant execute on function public.garmin_claim(text, text) to authenticated;
