-- Apple Watch en direct : à exécuter une fois dans Supabase › SQL Editor.
-- live_view : ce que la montre affiche (écrit par le téléphone qui pointe la séance)
-- live_hr   : dernière FC de chaque athlète (écrite par la fonction watch-live, lue par le pointeur)
-- live_taps : boutons touchés sur la montre (insérés par watch-live, appliqués par le téléphone qui pointe)

create table if not exists public.live_view (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  view jsonb not null,
  by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create table if not exists public.live_hr (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  bpm int,
  zone int,
  at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create table if not exists public.live_taps (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  at_ms bigint not null,
  done_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists live_taps_session on public.live_taps(session_id, id);

alter table public.live_view enable row level security;
alter table public.live_hr enable row level security;
alter table public.live_taps enable row level security;

drop policy if exists lv_read on public.live_view;
create policy lv_read on public.live_view for select using (public.can_see_session(session_id));
drop policy if exists lv_write on public.live_view;
create policy lv_write on public.live_view for all using (public.can_edit_session(session_id)) with check (public.can_edit_session(session_id));

drop policy if exists lh_read on public.live_hr;
create policy lh_read on public.live_hr for select using (public.can_see_session(session_id));

drop policy if exists lt_read on public.live_taps;
create policy lt_read on public.live_taps for select using (public.can_edit_session(session_id));
-- Le téléphone qui pointe « réserve » le tap (done_by) avant de l'appliquer : un seul téléphone l'applique
drop policy if exists lt_claim on public.live_taps;
create policy lt_claim on public.live_taps for update using (public.can_edit_session(session_id) and done_by is null) with check (done_by = auth.uid());

-- Suivi en temps réel
do $$ begin
  begin alter publication supabase_realtime add table public.live_hr; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.live_taps; exception when duplicate_object then null; end;
end $$;

-- Ménage : taps de plus de 2 jours
delete from public.live_taps where created_at < now() - interval '2 days';
