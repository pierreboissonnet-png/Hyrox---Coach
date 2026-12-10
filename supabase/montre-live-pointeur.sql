-- Apple Watch en direct : le pointeur désigné (sessions.timekeeper) doit pouvoir publier l'écran montre,
-- voir la FC en direct et appliquer les boutons de la montre, même s'il n'est pas dans le duo.
-- À exécuter une fois dans Supabase › SQL Editor (après montre-live.sql).
create or replace function public.can_point_session(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from sessions s where s.id = sid and (s.owner = auth.uid() or s.timekeeper = auth.uid() or (s.team_id is not null and public.is_active_member(s.team_id))));
$$;

drop policy if exists lv_read on public.live_view;
create policy lv_read on public.live_view for select using (public.can_see_session(session_id) or public.can_point_session(session_id));
drop policy if exists lv_write on public.live_view;
create policy lv_write on public.live_view for all using (public.can_point_session(session_id)) with check (public.can_point_session(session_id));

drop policy if exists lh_read on public.live_hr;
create policy lh_read on public.live_hr for select using (public.can_see_session(session_id) or public.can_point_session(session_id));

drop policy if exists lt_read on public.live_taps;
create policy lt_read on public.live_taps for select using (public.can_point_session(session_id));
drop policy if exists lt_claim on public.live_taps;
create policy lt_claim on public.live_taps for update using (public.can_point_session(session_id) and done_by is null) with check (done_by = auth.uid());
