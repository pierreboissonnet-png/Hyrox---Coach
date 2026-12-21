import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Field, Seg, Sheet, Empty, Icon, Stat, useToast, useLoad, TIME, go } from '../ui.jsx'
import { SessionRow } from './Sessions.jsx'
import { LineChart, DeltaBars, COLORS } from '../charts.jsx'
import { STATIONS, SEGS, STATION, normPlan, planRelays, fmt, fd, parseT, frDate, fmtU, tone, daysUntil, lapTargets, parseLaps } from '../lib/hyrox.js'
import { summary, athleteStats, isComplete, cyclePerformance } from '../lib/analyze.js'
import { normData } from '../lib/session.js'
import { predictDuo, estimatePartner, planFromPrediction } from '../lib/predict.js'
import { plansOf, partnerOf, RACE_TYPE, upcoming, kindOf, isDuo, teamSub, TEAM_KINDS } from './common.js'
import { GroupDetail } from './Groups.jsx'
import { gapsOf, withSelf, SELF_STATES } from '../lib/gaps.js'
import { datesOf, soloSeries, duoSeries, realResults, expectedCurve, firstOf, lastOf, valueAt, isoOfNum, dayNum, statsAt, fillStats } from '../lib/trend.js'
import { isErg, ergUpdate, withDur, paceOf, distOf, rowsOf, stratOf, doneQty, ergTime, ergEstimate, gainBy, fmtPace } from '../lib/relayplan.js'
import { addDays } from '../lib/plan.js'
import { TrendCard } from './Trend.jsx'
import { todayISO } from '../lib/hyrox.js'

export const slotsOf = t => {
  const p = (t.plan && t.plan.slots) || {}
  const ms = [...t.members].sort((a, b) => (a.joined_at || '').localeCompare(b.joined_at || ''))
  return { A: p.A || (ms[0] && ms[0].user_id), B: p.B || (ms[1] && ms[1].user_id) }
}
export const slotName = (t, w) => { const id = slotsOf(t)[w]; const m = t.members.find(x => x.user_id === id); return m ? m.profile.display_name : w === 'A' ? 'Athlète A' : 'Athlète B' }

export function Teams() {
  const { teams, profile } = useApp()
  const [sheet, setSheet] = useState(null)
  const act = teams.filter(t => t.members.some(m => m.user_id === profile.id && !m.left_at))
  const old = teams.filter(t => !act.includes(t))
  // Un seul duo actif : l'onglet Duo l'ouvre directement
  if (act.length === 1 && !new URLSearchParams(location.hash.split('?')[1] || '').get('tous')) return <TeamDetail id={act[0].id} root />
  return <Page title="Équipes" subtitle="Duo Hyrox (2), relais Hyrox (4) ou groupe (Hurricane Heat, marathon, 10 km… jusqu’à 30).">
    <div className="row-gap" style={{ marginBottom: 8 }}>
      <button className="btn" style={{ flex: 1 }} onClick={() => setSheet('create')}><Icon name="plus" size={18} />Créer</button>
      <button className="btn glass" style={{ flex: 1 }} onClick={() => setSheet('join')}>Rejoindre</button>
    </div>
    <Sec title="Mes équipes">
      {act.length ? <List>{act.map(t => <Row key={t.id} icon="team" color={TEAM_KINDS[kindOf(t)].color} title={t.name} sub={teamSub(t, profile.id) + (isDuo(t) ? ' · ' + (t.division === 'pro' ? 'Pro' : 'Open') + ' ' + t.category : '')} href={'#/equipe/' + t.id} />)}</List>
        : <div className="glass card"><Empty icon="team">Pas encore d’équipe. Créez-en une et partagez le code.</Empty></div>}
    </Sec>
    {old.length > 0 && <Sec title="Anciennes équipes" foot="Vos séances passées restent dans vos statistiques personnelles et servent à estimer vos temps avec un nouveau partenaire.">
      <List>{old.map(t => <Row key={t.id} icon="team" color="#8e8e93" title={t.name} sub={'Avec ' + ((partnerOf(t, profile.id) || {}).profile || {}).display_name} href={'#/equipe/' + t.id} />)}</List>
    </Sec>}
    {sheet && <TeamSheet mode={sheet} onClose={() => setSheet(null)} />}
  </Page>
}

function TeamSheet({ mode, onClose }) {
  const { reload, profile } = useApp(), toast = useToast()
  const [f, setF] = useState({ name: '', division: 'open', category: 'mixte', code: '', kind: 'duo' })
  const [err, setErr] = useState('')
  async function go() {
    setErr('')
    try {
      const id = mode === 'create' ? await api.teams.create(f.name.trim() || TEAM_KINDS[f.kind].label + ' de ' + profile.display_name, f.division, f.category, f.kind) : await api.teams.join(f.code)
      await reload(); toast(mode === 'create' ? 'Équipe créée : partagez le code' : 'Bienvenue dans l’équipe'); onClose(); location.hash = '#/equipe/' + id
    } catch (e) { setErr(/create_team|function/i.test(e.message) && f.kind !== 'duo' ? 'Relais et groupes arrivent avec la mise à jour du serveur (script v2-1-equipes.sql).' : e.message) }
  }
  const K = { duo: 'Hyrox à deux : plan de relais par atelier, pointage A/B, prédictions du duo.', relais: 'Hyrox Relay à 4 : chacun fait 2 courses et 2 ateliers, chrono commun, fil et suivi en direct.', groupe: 'Hurricane Heat, marathon, semi, 10 km… jusqu’à 30 : course commune, fil, séances de groupe et suivi en direct.' }
  return <Sheet title={mode === 'create' ? 'Nouvelle équipe' : 'Rejoindre une équipe'} onClose={onClose}>
    {mode === 'create' ? <>
      <Seg value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[['duo', 'Duo'], ['relais', 'Relais (4)'], ['groupe', 'Groupe']]} />
      <p className="small muted" style={{ margin: '6px 4px 10px' }}>{K[f.kind]}</p>
      <List><Field label="Nom"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder={f.kind === 'groupe' ? 'Team HH12' : f.kind === 'relais' ? 'Les 4 fantastiques' : 'Les Rox'} /></Field></List>
      {f.kind !== 'groupe' && <><h2 className="sec">Division</h2><Seg value={f.division} onChange={v => setF({ ...f, division: v })} options={[['open', 'Open'], ['pro', 'Pro']]} />
      <h2 className="sec">Catégorie</h2><Seg value={f.category} onChange={v => setF({ ...f, category: v })} options={[['homme', 'Hommes'], ['femme', 'Femmes'], ['mixte', 'Mixte']]} /></>}
      {f.kind === 'duo' && <p className="note">Changement de partenaire ? Créez un nouveau duo : l’ancien partenaire ne verra pas vos nouvelles séances, et vos temps passés serviront à proposer des objectifs.</p>}
      {f.kind !== 'duo' && <p className="note">Les membres voient les séances des autres (nom, date, durée) dans le fil, jamais leur cardio ni leurs données de santé. Ils deviennent amis automatiquement.</p>}
    </> : <List><Field label="Code reçu"><input value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="AB12CD" autoCapitalize="characters" /></Field></List>}
    {err && <p className="err">{err}</p>}
    <button className="btn block" style={{ marginTop: 14 }} onClick={go} disabled={mode === 'join' && f.code.length < 4}>{mode === 'create' ? 'Créer' : 'Rejoindre'}</button>
  </Sheet>
}

export function TeamDetail({ id, root }) {
  const { teams } = useApp(), t = teams.find(x => x.id === id)
  return t && !isDuo(t) ? <GroupDetail key={id} id={id} root={root} /> : <DuoDetail key={id} id={id} root={root} />
}
function DuoDetail({ id, root }) {
  const { teams, sessions, races, profile, reload } = useApp(), toast = useToast()
  const t = teams.find(x => x.id === id)
  const plans = plansOf(teams)
  const ts = useMemo(() => t ? sessions.filter(s => s.team_id === t.id) : [], [sessions, t])
  const sums = useMemo(() => t ? ts.map(s => ({ s, sum: summary(s, t.plan) })) : [], [ts, t])
  if (!t) return <Page back="#/equipe" title="Équipe"><Empty>Équipe introuvable.</Empty></Page>
  const me = t.members.find(m => m.user_id === profile.id), active = me && !me.left_at
  const partner = partnerOf(t, profile.id)
  const complete = sums.filter(x => x.sum.complete).sort((a, b) => a.s.session_date.localeCompare(b.s.session_date))
  const best = complete.length ? complete.reduce((a, b) => a.sum.all.t < b.sum.all.t ? a : b) : null
  const lastSum = sums.find(x => x.sum.st.n)
  const plan = normPlan(t.plan)
  const objTotal = SEGS.reduce((a, g) => a + (plan.obj[g.id] || 0), 0)
  const teamRaces = races.filter(r => r.team_id === t.id)
  async function rename() { const n = (prompt('Nouveau nom de l’équipe', t.name) || '').trim(); if (!n || n === t.name) return; try { await api.teams.update(t.id, { name: n.slice(0, 60) }); await reload(['teams']); toast('Équipe renommée') } catch (e) { toast(e.message) } }
  async function leave() { if (!confirm('Quitter ce duo ? Vos séances restent dans vos statistiques.')) return; await api.teams.leave(t.id); await reload(); location.hash = '#/equipe' }
  async function share() {
    const text = `Rejoins mon duo « ${t.name} » sur Hyrox Coach avec le code ${t.invite_code} : ${location.origin}`
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Invitation copiée') } } catch {}
  }
  const q = new URLSearchParams(location.hash.split('?')[1] || ''), tab = q.get('t') || 'progres'
  const setTab = v => go('#/equipe/' + t.id + (v === 'progres' ? '' : '?t=' + v), true)
  const nextRace = upcoming(teamRaces)[0]
  return <Page back={root ? null : '#/equipe'} title={t.name} subtitle={`${t.division === 'pro' ? 'Pro' : 'Open'} · ${t.category}${active ? '' : ' · ancien duo'}`}
    actions={root ? <a className="btn glass small" href="#/equipe?tous=1">Mes duos</a> : null}>
    <div className="stats three" style={{ marginTop: 0 }}>
      <Stat k="Objectif" v={nextRace && nextRace.goal_seconds ? fmt(nextRace.goal_seconds) : fmt(objTotal)} d={nextRace && nextRace.goal_seconds ? 'course' : 'plan'} />
      <Stat k="Meilleur" v={best ? fmt(best.sum.all.t) : '—'} d={best ? frDate(best.s.session_date) : ts.length + ' séances'} />
      <Stat k="Course" v={nextRace ? 'J−' + daysUntil(nextRace.race_date) : '—'} d={nextRace ? nextRace.name : 'à programmer'} />
    </div>
    <div className="sticky-tabs" style={{ marginBottom: 10 }}><Seg value={tab} onChange={setTab} options={[['progres', 'Progrès'], ['plan', 'Plan de course'], ['seances', 'Séances (' + ts.length + ')']]} /></div>
    {tab === 'plan' && <>
      <PlanEditor id={t.id} embedded />
      <h2 className="sec">Courses du duo</h2>
      <List>
        {teamRaces.map(r => <Row key={r.id} icon="flag" color="#ff9f0a" title={r.name} sub={frDate(r.race_date) + ' · ' + RACE_TYPE(r)} value={r.goal_seconds ? fmt(r.goal_seconds) : ''} href={'#/course/' + r.id} />)}
        {active && <Row icon="plus" color="#ff9f0a" title="Programmer un Hyrox avec ce duo" onClick={() => { try { localStorage.setItem('hx-race-prefill', JSON.stringify({ format: 'duo', team_id: t.id, division: t.division, category: t.category })) } catch {} location.hash = '#/plan/courses' }} />}
      </List>
    </>}
    {tab === 'seances' && (ts.length ? <List>{[...ts].sort((x, y) => y.session_date.localeCompare(x.session_date)).map(s => <SessionRow key={s.id} s={s} />)}</List> : <div className="glass card"><Empty icon="timer">Aucune séance du duo pour l’instant.</Empty></div>)}
    {tab === 'progres' && <>
    <List>
      {t.members.map(m => <Row key={m.user_id} icon="user" color={slotsOf(t).A === m.user_id ? COLORS.A : COLORS.B} title={m.profile.display_name + (m.user_id === profile.id ? ' (moi)' : '')} sub={[m.profile.sex === 'F' ? 'Femme' : m.profile.sex === 'M' ? 'Homme' : '', m.profile.weight_kg ? m.profile.weight_kg + ' kg' : '', m.left_at ? 'a quitté le duo' : ''].filter(Boolean).join(' · ')} />)}
      {t.members.length < 2 && <Row icon="plus" color="#8e8e93" title={'Code d’invitation : ' + t.invite_code} sub="À transmettre à votre partenaire" onClick={share} />}
    </List>

    <h2 className="sec">Progression du duo</h2>
    <TeamTrend t={t} objTotal={objTotal} />
    {lastSum && <div className="glass card"><div className="small muted" style={{ marginBottom: 6 }}>Ateliers vs objectif · {lastSum.s.name}</div><DeltaBars rows={lastSum.sum.stations.map(x => ({ label: x.label, d: x.d }))} /></div>}

    <Predictions team={t} />

    {active && <><div className="row-gap" style={{ marginTop: 16 }}>
      <button className="btn glass small" onClick={share}><Icon name="copy" size={16} />Inviter ({t.invite_code})</button>
      <button className="btn glass small" onClick={rename}>Renommer</button>
      <span className="spacer" /><button className="btn plain small" style={{ color: 'var(--bad)' }} onClick={leave}>Quitter le duo</button></div></>}
    </>}
  </Page>
}

function Predictions({ team }) {
  const { teams, sessions, profile, reload } = useApp(), toast = useToast()
  const [coef, setCoef] = useState(1)
  const plans = plansOf(teams)
  const partner = partnerOf(team, profile.id)
  // Pour une athlète qui déclare son cycle : les séances en phase défavorable comptent moins
  const female = profile.sex === 'F'
  const cyc = useLoad(() => female && profile.consent_health ? api.journal.list('cycle') : [], [female])
  const mine = useMemo(() => { const E = female ? cyc.data || [] : []; const w = E.length ? cyclePerformance(profile.id, sessions, plans, E).weight : null; return athleteStats(profile.id, sessions, plans, { weight: w }) }, [sessions, teams, cyc.data, female])
  const shared = partner ? sessions.filter(s => s.athletes && Object.values(s.athletes).includes(partner.user_id)) : []
  const pStats = useMemo(() => partner && shared.length ? athleteStats(partner.user_id, sessions, plans) : null, [sessions, partner])
  // Ancien partenaire avec le plus de séances communes : base de l'estimation
  const prev = useMemo(() => {
    let bestId = null, n = 0
    teams.filter(t => t.id !== team.id).forEach(t => t.members.forEach(m => {
      if (m.user_id === profile.id) return
      const k = sessions.filter(s => s.team_id === t.id && Object.values(s.athletes || {}).includes(m.user_id)).length
      if (k > n) { n = k; bestId = m }
    }))
    return bestId ? { member: bestId, stats: athleteStats(bestId.user_id, sessions, plans) } : null
  }, [sessions, teams])
  let other = pStats, note = ''
  if (!pStats && prev && partner) { other = estimatePartner(prev.stats, prev.member.profile, partner.profile, coef); note = `Estimation : temps de ${prev.member.profile.display_name} (ancien partenaire) pondérés par le profil de ${partner.profile.display_name} (sexe, âge, poids) × ${coef.toFixed(2).replace('.', ',')}.` }
  else if (!pStats && prev && !partner) { other = estimatePartner(prev.stats, prev.member.profile, prev.member.profile, coef); note = `En attendant votre partenaire : base ${prev.member.profile.display_name} × ${coef.toFixed(2).replace('.', ',')}.` }
  if (!mine.sessions && !other) return <><h2 className="sec">Temps prédit</h2><div className="glass card"><p className="muted small" style={{ margin: 0 }}>Les prédictions apparaissent après une première séance pointée.</p></div></>
  const plan = normPlan(team.plan)
  const pred = predictDuo(mine.sessions ? mine : null, other, team.plan, { runKm: 1 })
  const slots = slotsOf(team), meIsA = slots.A === profile.id
  async function apply() {
    const p = planFromPrediction(team.plan, pred)
    // Répartition suggérée : on recale les tranches de chaque atelier selon la part calculée
    await api.teams.update(team.id, { plan: { ...team.plan, obj: p.obj } }); await reload(['teams']); toast('Objectifs du plan mis à jour')
  }
  return <>
    <h2 className="sec">Temps prédit {pred.estimated && <span className="badge warn">estimation</span>}</h2>
    <div className="glass card">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-.03em' }} className="num">{fmt(pred.total)}</span><span className="muted small">course officielle (8 × 1 km)</span></div>
      {note && <p className="small muted">{note}</p>}
      {pred.estimated && <><div className="small" style={{ marginTop: 6 }}>Réglage manuel du nouveau partenaire : {coef < 1 ? 'plus rapide' : coef > 1 ? 'plus lent' : 'identique'} ({Math.round((coef - 1) * 100)} %)</div>
        <input type="range" min="0.8" max="1.25" step="0.01" value={coef} onChange={e => setCoef(+e.target.value)} aria-label="Coefficient" /></>}
      <table className="tbl" style={{ marginTop: 8 }}><thead><tr><th>Atelier</th><th className="r">Prédit</th><th className="r">Objectif</th><th className="r">Part {profile.display_name}</th></tr></thead>
        <tbody>{STATIONS.map(x => <tr key={x.id}><td>{x.label}</td><td className="r num">{fmt(pred.seg[x.id])}</td><td className="r num faint">{fmt(plan.obj[x.id])}</td>
          <td className="r num">{pred.share[x.id] != null ? Math.round((meIsA || !partner ? pred.share[x.id] : 1 - pred.share[x.id]) * 100) + ' %' : '—'}</td></tr>)}
          <tr><td>Courses</td><td className="r num">{pred.pace ? fmt(pred.pace) + '/km' : '—'}</td><td className="r num faint">{fmt(plan.obj.r1)}</td><td /></tr></tbody></table>
      <p className="small muted">Chaque atelier est partagé pour que chacun travaille le même temps ; en course, le duo va à l’allure du plus lent.{pred.missing.length ? ' Sans données : ' + pred.missing.join(', ') + ' (objectif du plan).' : ''}</p>
      <button className="btn tinted small" onClick={apply}>Appliquer aux objectifs du plan</button>
    </div>
  </>
}

/**
 * Tendances du duo : trajectoire visée, temps du duo estimé, temps solo de chacun ;
 * puis objectifs de chaque coéquipier et prochain palier à atteindre.
 */
/** Courbe du duo affichée ailleurs (fiche course) */
export function RaceTeamTrend({ t }) { const plan = normPlan(t.plan); return <TeamTrend t={t} objTotal={SEGS.reduce((a, g) => a + (plan.obj[g.id] || 0), 0)} /> }
function TeamTrend({ t, objTotal }) {
  const { sessions, teams, races, profile, reload } = useApp(), toast = useToast()
  const sl0 = slotsOf(t), others = [sl0.A, sl0.B].filter(u => u && u !== profile.id)
  const lv = useLoad(() => api.journal.list('level'), [])
  const sh = useLoad(() => api.levels.shared(others), [others.join()])
  const T = useMemo(() => {
    if (lv.loading || sh.loading) return null
    const plans = plansOf(teams), today = todayISO(), sl = slotsOf(t), level = (lv.data || [])[0] || null
    // Mêmes données pour les deux coéquipiers (sinon chacun voit une courbe différente) : un bilan « Mon niveau »
    // n'entre dans les courbes du duo que s'il est partagé. Le mien non partagé sert seulement à mes objectifs déclarés.
    const mineShared = !!(level && level.data && level.data.share)
    const lvOf = uid => uid === profile.id ? (mineShared ? level : null) : ((sh.data || []).find(x => x.user_id === uid) || null)
    const race = upcoming(races).filter(r => r.team_id === t.id).sort((a, b) => (a.priority === 'A' ? 0 : 1) - (b.priority === 'A' ? 0 : 1))[0] || null
    // Un seul objectif : le plus ambitieux entre la course et le plan
    const raceGoal = race && race.goal_seconds, goal = raceGoal && objTotal ? Math.min(raceGoal, objTotal) : (raceGoal || objTotal)
    const conflict = raceGoal && objTotal && Math.abs(raceGoal - objTotal) > 30 ? { raceGoal, objTotal } : null
    const ts = sessions.filter(s => s.team_id === t.id).map(s => s.session_date).filter(d => d <= today).sort()
    let from = ts[0] && ts[0] < addDays(today, -56) ? ts[0] : addDays(today, -56)
    if (from < addDays(today, -180)) from = addDays(today, -180)
    const ids = [sl.A, sl.B].filter(Boolean), dates = datesOf(ids, sessions, from, today)
    const prof = u => (t.members.find(x => x.user_id === u) || {}).profile || null
    const duo = duoSeries(sl.A, sl.B, sessions, plans, lvOf(sl.A), t.plan, dates, prof(sl.A), prof(sl.B), lvOf(sl.B))
    const solo = Object.fromEntries(ids.map(u => [u, soloSeries(u, sessions, plans, lvOf(u), dates)]))
    const real = realResults(sessions, plans, s => s.team_id === t.id)
    const E0 = firstOf(duo), raceIso = race ? race.race_date : null
    const expected = E0 && raceIso ? expectedCurve(isoOfNum(E0[0]), E0[1], raceIso, goal) : []
    // Objectifs individuels : même progression relative que le duo + objectifs déclarés dans « Mon niveau »
    // Calculé sur l'estimation ACTUELLE (et non celle du début de la courbe, qui pouvait être bien plus lente faute de données) :
    // chacun doit encore gagner la même part que le duo ; un objectif n'est jamais plus lent que l'estimation actuelle.
    const D1 = lastOf(duo), r = D1 && goal ? Math.min(1, goal / D1[1]) : null
    const who = ids.map(u => {
      const m = t.members.find(x => x.user_id === u), pts = solo[u], s0 = firstOf(pts), now = lastOf(pts), L = lvOf(u)
      const G = withSelf(gapsOf(statsAt(u, sessions, plans, L, today), { profile: m ? m.profile : {} }), L && L.data && L.data.self).filter(g => g.kind !== 'test').slice(0, 3)
      return { u, me: u === profile.id, name: m ? m.profile.display_name : '?', color: u === sl.A ? COLORS.A : COLORS.B, now: now && now[1], target: now && r ? Math.round(now[1] * r) : null, gaps: G,
        shared: u === profile.id ? mineShared : !!L, self: ((u === profile.id ? level : L) && (u === profile.id ? level : L).data && (u === profile.id ? level : L).data.self) || null }
    })
    // Prochain palier : là où la trajectoire attend le duo dans 4 semaines (ou à la prochaine course avant)
    const nowD = lastOf(duo), next = upcoming(races).find(x => x.team_id === t.id && raceIso && x.race_date < raceIso)
    const stepIso = next && next.race_date < addDays(today, 42) ? next.race_date : raceIso && addDays(today, 28) > raceIso ? raceIso : addDays(today, 28)
    const stepV = expected.length ? Math.round(valueAt(expected, dayNum(stepIso))) : null
    const a = fillStats(statsAt(sl.A, sessions, plans, lvOf(sl.A), today)), b = sl.B ? fillStats(statsAt(sl.B, sessions, plans, lvOf(sl.B), today)) : null
    const pred = a || b ? predictDuo(a || estimatePartner(b, prof(sl.B), prof(sl.A)), b || estimatePartner(a, prof(sl.A), prof(sl.B)), t.plan) : null, plan = normPlan(t.plan)
    const prio = pred ? STATIONS.map(x => ({ x, d: pred.seg[x.id] - (plan.obj[x.id] || 0) })).sort((p, q) => q.d - p.d)[0] : null
    const rough = !!((a && a.rough) || (b && b.rough))
    return { duo, solo, real, expected, goal, race, raceIso, who, nowD, stepIso, stepV, next, prio, sl, conflict, rough, a, b, profA: prof(sl.A), profB: prof(sl.B) }
  }, [lv.loading, sh.loading, sessions, teams, races, t])
  async function alignRace() {
    try { await api.races.save({ id: T.race.id, goal_seconds: T.conflict.objTotal }); await reload(['races']); toast('Objectif de la course aligné sur le plan') } catch (e) { toast('Modification impossible : ' + e.message) }
  }
  async function alignPlan() {
    const P = normPlan(t.plan), f = T.conflict.raceGoal / T.conflict.objTotal, obj = Object.fromEntries(Object.entries(P.obj).map(([k, v]) => [k, Math.round(v * f)]))
    try { await api.teams.update(t.id, { plan: { ...t.plan, obj } }); await reload(['teams']); toast('Objectifs du plan alignés sur la course') } catch (e) { toast('Modification impossible : ' + e.message) }
  }
  if (!T || !firstOf(T.duo)) return <div className="glass card small"><b>Tendances du duo</b><div className="muted">Les courbes apparaissent dès qu’une séance du duo contient des temps de course (ou que l’un de vous a rempli « Mon niveau »).</div></div>
  const partnerHidden = T.who.find(w => !w.me && !w.shared), meHidden = T.who.find(w => w.me && !w.shared)
  return <>
    <TrendCard title="Tendances du duo" raceIso={T.raceIso} goal={T.goal} expected={T.expected}
      lines={[{ label: 'Duo (estimé)', color: COLORS.C, pts: T.duo, dots: true, width: 3 },
        ...T.who.map(w => ({ label: w.name + ' (solo)', color: w.color, pts: T.solo[w.u], width: 1.5, opacity: 0.8 })),
        ...(T.real.length ? [{ label: 'Séances complètes', color: '#ff375f', pts: T.real, dots: true, width: 0.01 }] : [])]}
      foot={(T.rough ? 'Estimation approximative : peu de temps d’ateliers connus (pointez les relais en séance ou remplissez « Mon niveau » pour l’affiner). ' : '') + (T.race ? '' : 'Programmez un Hyrox avec ce duo pour voir la trajectoire jusqu’au jour J.')}>
      {T.conflict && <div className="note small" style={{ marginBottom: 0 }}>
        Deux objectifs différents : <b>{fmt(T.conflict.raceGoal)}</b> pour « {T.race.name} » et <b>{fmt(T.conflict.objTotal)}</b> dans le plan. La courbe vise le plus ambitieux ({fmt(T.goal)}).
        <div className="row-gap" style={{ marginTop: 6 }}>{T.conflict.raceGoal > T.conflict.objTotal
          ? <button className="btn tinted small" onClick={alignRace}>Mettre la course à {fmt(T.conflict.objTotal)}</button>
          : <button className="btn tinted small" onClick={alignPlan}>Ajuster le plan à {fmt(T.conflict.raceGoal)}</button>}</div></div>}
    </TrendCard>
    <DuoTargets t={t} a={T.a} b={T.b} profA={T.profA} profB={T.profB} race={T.race} />
    <h2 className="sec">Objectifs de chacun</h2>
    <List>{T.who.map(w => <div className="row stack" key={w.u}>
      <div className="row-gap"><span style={{ width: 10, height: 10, borderRadius: 5, background: w.color, display: 'inline-block' }} /><b>{w.name}{w.me ? ' (moi)' : ''}</b><span className="spacer" />
        <span className="small">solo estimé <b className="num">{w.now ? fmt(w.now) : '—'}</b>{w.target ? <> → visé <b className="num">{fmt(w.target)}</b></> : ''}</span></div>
      <DeclaredGoals self={w.self} sex={(t.members.find(x => x.user_id === w.u) || {}).profile?.sex} />
      {w.gaps.length > 0 && <span className="small muted">Priorités du plan : {w.gaps.map(g => g.label).join(', ')}.</span>}
      {!w.me && !w.shared && <span className="small muted">{w.name} n’a pas encore partagé son niveau : ses objectifs et sa courbe apparaîtront ici s’il ou elle l’active dans « Mon niveau ».</span>}
    </div>)}</List>
    {meHidden && <div className="glass card" style={{ marginTop: 14 }}><p className="small muted" style={{ margin: '0 0 12px' }}>Votre bilan « Mon niveau » n’est pas partagé : il n’entre pas dans les courbes du duo, pour que vous voyiez tous les deux exactement la même courbe. Partagez-le pour qu’elle en tienne compte.</p>
      <a className="btn tinted small block" href="#/progres/niveau">Partager mon niveau avec {partnerHidden ? 'mon duo' : T.who.find(w => !w.me)?.name || 'mon duo'}</a></div>}
    {T.stepV != null && T.nowD && <>
      <h2 className="sec">Prochain objectif du duo</h2>
      <div className="glass card">
        <div className="row-gap" style={{ alignItems: 'baseline' }}><span style={{ fontSize: 28, fontWeight: 800 }} className="num">{fmt(T.stepV)}</span>
          <span className="muted small">d’ici le {frDate(T.stepIso)}{T.next && T.stepIso === T.next.race_date ? ' (' + T.next.name + ')' : ''}</span></div>
        <p className="small" style={{ margin: '6px 0 0' }}>{T.nowD[1] > T.stepV ? <>Soit <b>{fmt(T.nowD[1] - T.stepV)}</b> à gagner par rapport à l’estimation actuelle ({fmt(T.nowD[1])}).</> : <>Déjà atteint avec l’estimation actuelle ({fmt(T.nowD[1])}) : gardez le cap.</>}
          {T.prio && T.prio.d > 5 ? <> Plus gros levier : <b>{T.prio.x.label}</b> ({fd(T.prio.d)} sur l’objectif du plan).</> : ''}</p>
      </div></>}
  </>
}

/** Objectifs déclarés dans « Mon niveau » : charges et allure actuelles → visées, avec jauge, et ateliers urgents */
const URG = { 1: ['faible', ''], 2: ['moyenne', 'warn'], 3: ['haute', 'bad'] }
const paceTxt = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0') + '/km'
function DeclaredGoals({ self }) {
  if (!self) return null
  const label = id => id === 'run' ? 'Course' : id === 'force' ? 'Force générale' : (STATION[id] || {}).label || id
  const kind = id => id === 'run' ? 'run' : id === 'force' ? 'force' : 'station'
  const L = Object.entries(self).filter(([, v]) => v && v.state && v.state !== 'maitrise' && v.state !== 'inconnu').sort((a, b) => (b[1].urgency || 2) - (a[1].urgency || 2)).slice(0, 4)
  if (!L.length) return <span className="small muted">Ressenti : tout est maîtrisé ou non renseigné.</span>
  return <div style={{ display: 'grid', gap: 6, margin: '2px 0' }}>{L.map(([id, v]) => {
    const st = ((SELF_STATES[kind(id)] || []).find(x => x[0] === v.state) || [0, v.state])[1]
    const run = id === 'run', has = v.cur && v.target, pct = has ? Math.max(0, Math.min(1, run ? v.target / v.cur : v.cur / v.target)) : null
    const u = URG[v.urgency || 2]
    return <div key={id} className="small">
      <div className="row-gap" style={{ gap: 6 }}><b>{label(id)}</b><span className="muted">{st.toLowerCase()}</span><span className="spacer" />{u[1] ? <span className={'badge ' + u[1]}>urgence {u[0]}</span> : null}</div>
      {has && <div className="row-gap" style={{ gap: 8, marginTop: 3, flexWrap: 'nowrap' }}>
        <span style={{ flex: 1, position: 'relative', height: 8, background: 'var(--fill)', borderRadius: 99 }}><span style={{ position: 'absolute', inset: 0, width: pct * 100 + '%', background: pct >= 1 ? 'var(--good)' : 'var(--accent)', borderRadius: 99 }} /></span>
        <span className="num" style={{ whiteSpace: 'nowrap' }}>{run ? paceTxt(v.cur) + ' → ' + paceTxt(v.target) : v.cur + ' → ' + v.target + ' kg'}</span></div>}
    </div>
  })}</div>
}

// ---------- éditeur de plan ----------
/** Cibles du duo : allures de chacun (course, SkiErg, rameur) et quantités par personne sur chaque atelier, d'après le plan */
function DuoTargets({ t, a, b, profA, profB, race }) {
  const { reload } = useApp(), toast = useToast()
  const plan = normPlan(t.plan), nA = slotName(t, 'A'), nB = slotName(t, 'B'), N = { A: nA, B: nB }
  const now = { A: a, B: b }, prof = { A: profA || {}, B: profB || {} }
  const weeks = race ? Math.max(0, (Date.parse(race.race_date) - Date.now()) / (7 * 864e5)) : 0
  const runT = plan.obj.r1 ? plan.obj.r1 / (plan.runKm || 1) : null
  // allure cible d'un athlète sur un ergo : allures saisies dans ses relais, sinon allure moyenne de l'objectif répartie selon le niveau actuel
  const ergT = (id, w) => {
    const R = (plan.strat[id] && plan.strat[id].t) || [], mine = R.filter(r => r.w === w && r.pace > 0 && r.b > r.a)
    if (mine.length) return Math.round(mine.reduce((s, r) => s + r.pace * (r.b - r.a), 0) / mine.reduce((s, r) => s + (r.b - r.a), 0))
    const work = Math.max(0, (plan.obj[id] || 0) - ((plan.strat[id] || {}).trans || 0) * Math.max(0, planRelays(plan, id).length - 1)); if (!work) return null
    const avg = work / 2, pA = paceOf(now.A, id, prof.A.sex), pB = paceOf(now.B, id, prof.B.sex), m = (pA + pB) / 2
    return Math.round(avg * (w === 'A' ? pA : pB) / m)
  }
  const qty = id => { const o = { A: 0, B: 0 }, P = { A: paceOf(now.A, id, prof.A.sex), B: paceOf(now.B, id, prof.B.sex) }; rowsOf(plan.strat[id], id, P).forEach(r => { o[r.w] += +r.q || 0 }); return o }
  async function recalc() {
    const f = 1 - gainBy(weeks), strat = { ...plan.strat }, obj = { ...plan.obj }
    ;['ski', 'row'].forEach(id => {
      const st = strat[id]; if (!st || !st.t || !st.t.length) return
      const P = { A: Math.round(paceOf(now.A, id, prof.A.sex) * f), B: Math.round(paceOf(now.B, id, prof.B.sex) * f) }
      const rows = rowsOf(st, id, P).map(r => ({ ...r, pace: P[r.w] }))
      // même distance par relais, nouvelle allure → nouvelle durée
      rows.forEach(r => { if (r.q > 0) r.dur = Math.round(r.q * r.pace / 500) })
      strat[id] = stratOf(rows, id, st); const tm = ergTime(rows, st.trans); if (tm) obj[id] = tm
    })
    try { await api.teams.update(t.id, { plan: { ...t.plan, strat, obj } }); await reload(['teams']); toast('Allures et objectifs des ergos recalculés') } catch (e) { toast('Impossible : ' + e.message) }
  }
  // Courses : on court ensemble, donc à l'allure du moins rapide
  const duoPace = (() => { const L = ['A', 'B'].filter(w => now[w] && now[w].pace > 0); if (!L.length) return null; const w = L.reduce((p, q) => now[q].pace > now[p].pace ? q : p); return { v: now[w].pace, n: N[w].split(' ')[0] } })()
  // Part de chacun sur l'ensemble des ateliers, pondérée par leur durée prévue
  const glob = (() => { let a = 0, tt = 0; STATIONS.forEach(x => { const q = qty(x.id), T2 = q.A + q.B, d = plan.obj[x.id] || 0; if (T2 && d) { a += q.A / T2 * d; tt += d } }); return tt ? a / tt : null })()
  const row = (label, f, cur) => <tr><td>{label}</td>{['A', 'B'].map(w => <td key={w} className="r num">{f(w)}{cur ? <div className="tiny muted">{cur(w)}</div> : null}</td>)}</tr>
  return <>
    <h2 className="sec">Cibles du duo</h2>
    <div className="glass card scroll-x">
      <table className="tbl"><thead><tr><th></th><th className="r"><span className="dotA" />{nA}</th><th className="r"><span className="dotB" />{nB}</th></tr></thead><tbody>
        <tr><td>Course (/km)<div className="tiny muted">ensemble</div></td><td colSpan={2} className="r num">{runT ? fmt(runT) : '—'}{duoPace ? <div className="tiny muted">actuel du duo {fmt(duoPace.v)} ({duoPace.n}, le moins rapide){runT && duoPace.v > runT + 2 ? ' · ' + fmt(duoPace.v - runT) + '/km à gagner' : ''}</div> : null}</td></tr>
        {row('SkiErg (/500 m)', w => ergT('ski', w) ? fmt(ergT('ski', w)) : '—', w => 'actuel ' + fmt(paceOf(now[w], 'ski', prof[w].sex)))}
        {row('Rameur (/500 m)', w => ergT('row', w) ? fmt(ergT('row', w)) : '—', w => 'actuel ' + fmt(paceOf(now[w], 'row', prof[w].sex)))}
        {STATIONS.map(x => { const q = qty(x.id), u = x.u.trim() === 'reps' ? ' reps' : ' m', T2 = q.A + q.B; return <React.Fragment key={x.id}>{row(x.label, w => q[w] ? Math.round(q[w]) + u : '—', T2 ? w => Math.round(q[w] / T2 * 100) + ' %' : null)}</React.Fragment> })}
        {glob && <tr style={{ fontWeight: 650 }}><td>Répartition globale<div className="tiny muted" style={{ fontWeight: 400 }}>pondérée par la durée des ateliers</div></td>{['A', 'B'].map(w => <td key={w} className="r num">{Math.round((w === 'A' ? glob : 1 - glob) * 100)} %</td>)}</tr>}
      </tbody></table>
    </div>
    <p className="foot">Course : vous courez ensemble, donc à l’allure du moins rapide du duo. Ergos : allures de vos relais du plan (ou réparties selon votre niveau actuel). Quantités : répartition du plan de course.</p>
    <div className="row-gap" style={{ marginTop: 6 }}>
      <button className="btn tinted small" onClick={recalc}>Recalculer les allures des ergos</button>
      <a className="btn glass small" href={'#/equipe/' + t.id + '/plan'}>Modifier la répartition</a>
    </div>
    <p className="tiny muted" style={{ margin: '4px 4px 0' }}>Le recalcul reprend vos allures actuelles{weeks >= 1 ? ` avec le progrès attendu d’ici la course (≈ ${Math.round(gainBy(weeks) * 100 * 10) / 10} %)` : ''}, garde les distances de chaque relais et met à jour l’objectif du SkiErg et du rameur.</p>
  </>
}

/** Relais d'un atelier, saisis un par un. Ergos : durée + allure → distance calculée ; sleds, fentes, farmers : mètres ; WB : reps ; burpees : mètres (+ sauts facultatifs). */
function StationRelays({ x, plan, setSt, setObj, names, paces, weeks }) {
  const st = plan.strat[x.id], erg = isErg(x.id), P = paces[x.id] || {}
  const rows0 = rowsOf(st, x.id, P), rows = erg ? withDur(rows0, P) : rows0
  const put = R => setSt(x.id, stratOf(R, x.id, st))
  const unit = x.u.trim() === 'reps' ? 'reps' : 'm', tot = x.tot, done = doneQty(rows), left = Math.round((tot - done) * 10) / 10
  const inp = { background: 'var(--glass)', borderRadius: 8, padding: '6px 8px', border: 0, width: 62, textAlign: 'right', fontSize: 15, flexShrink: 0, boxSizing: 'border-box' }
  // Repère indicatif (ateliers en mètres ou en reps) : temps par 10 m ou par rep pour tenir le temps fixé de l'atelier
  const obj = plan.obj[x.id] || 0, work = Math.max(0, obj - (st.trans || 0) * Math.max(0, rows.length - 1)), per = !erg && tot > 0 && work > 0 ? work / tot : null
  const step = unit === 'reps' ? 1 : 10, fmtS = v => v < 60 ? (Math.round(v * 10) / 10).toString().replace('.', ',') + ' s' : fmt(Math.round(v))
  const up = (k, patch) => put(rows.map((r, j) => j !== k ? r : erg ? ergUpdate(r, patch, P[patch.w || r.w] || 130) : { ...r, ...patch }))
  const add = () => { const last = rows[rows.length - 1], w = last ? (last.w === 'A' ? 'B' : 'A') : 'A'
    if (erg) { const pace = P[w] || 130, dur = last && last.dur ? last.dur : 30; put([...rows, { w, dur: left > 0 ? Math.max(1, Math.min(dur, Math.round(left * pace / 500))) : dur, pace }].map(r => ({ ...r, q: distOf(+r.dur, +r.pace) }))) }
    else put([...rows, { w, q: Math.max(0, Math.min(left, last ? last.q : (unit === 'reps' ? 10 : 10))) }]) }
  const planned = erg ? ergTime(rows, st.trans) : null
  const now = erg ? ergEstimate(rows, P, st.trans) : null, jj = erg && now ? Math.round(now * (1 - gainBy(weeks))) : null
  return <div className="row stack" style={{ background: 'var(--fill)' }}>
    <div className="row-gap small"><span>Objectif</span><input className="num" style={{ ...inp, width: 76 }} {...TIME} key={plan.obj[x.id]} defaultValue={fmt(plan.obj[x.id])} onBlur={e => { const v = parseT(e.target.value); if (v != null && !Number.isNaN(v)) setObj(x.id, v) }} />
      <span>Changement</span><input type="number" style={{ ...inp, width: 48 }} value={st.trans} onChange={e => setSt(x.id, { trans: +e.target.value })} /><span>s</span></div>
    {per && <div className="small muted">Pour tenir <b>{fmt(obj)}</b>{st.trans ? ' (changements compris)' : ''} : <b>≈ {fmtS(per * step)} {unit === 'reps' ? 'par rep' : 'par 10 m'}</b>, soit la durée indiquée à droite de chaque relais.</div>}
    {erg && <div className="small muted">Chaque relais = une <b>distance</b> à une <b>allure /500 m</b> : la durée se calcule. Allures actuelles : {names.A} {fmtPace(P.A)} · {names.B} {fmtPace(P.B)}.</div>}
    {rows.map((r, k) => <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: erg ? 6 : 0, borderBottom: erg && k < rows.length - 1 ? '1px solid var(--sep, rgba(0,0,0,.06))' : 0 }}>
     <div className="row-gap small" style={{ flexWrap: 'nowrap', gap: 6 }}>
      <span className="num muted" style={{ width: 16 }}>{k + 1}</span>
      <div className="seg" style={{ margin: 0, width: 120, flexShrink: 0 }}>{['A', 'B'].map(w => <button key={w} aria-pressed={r.w === w} style={{ fontSize: 13, padding: '6px 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => up(k, erg && !r.pace ? { w, pace: P[w] } : { w })}>{(names[w] || w).split(' ')[0]}</button>)}</div>
      <input inputMode={erg ? 'numeric' : 'decimal'} style={inp} value={r.q ?? ''} onChange={e => up(k, { q: e.target.value === '' ? null : +e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} aria-label={'Quantité du relais ' + (k + 1)} /><span className="muted">{unit}</span>
      {x.id === 'burp' ? <><input inputMode="numeric" style={{ ...inp, width: 44 }} value={r.jumps ?? ''} placeholder="sauts" onChange={e => up(k, { jumps: +e.target.value.replace(/\D/g, '') || null })} aria-label="Nombre de sauts (facultatif)" /><span className="tiny muted" style={{ flex: 1 }}>{r.jumps && r.q ? '≈ ' + String(Math.round(r.q / r.jumps * 100) / 100).replace('.', ',') + ' m/saut' : ''}</span></> : <span style={{ flex: 1 }} />}
      {per && +r.q > 0 && <span className="num tiny muted" style={{ whiteSpace: 'nowrap' }} title="Durée indicative du relais">≈ {fmt(Math.round(r.q * per))}</span>}
      <button className="btn plain small" style={{ padding: '2px 6px', color: 'var(--bad)' }} aria-label={'Supprimer le relais ' + (k + 1)} onClick={() => put(rows.filter((_, j) => j !== k))}>✕</button>
     </div>
     {erg && <div className="row-gap small" style={{ flexWrap: 'nowrap', gap: 6, paddingLeft: 22 }}>
      <span className="muted">à</span>
      <input style={{ ...inp, width: 66 }} {...TIME} key={'p' + r.pace} defaultValue={r.pace ? fmt(r.pace) : ''} placeholder={fmt(P[r.w] || 130)} onBlur={e => { const v = parseT(e.target.value); if (v > 0) up(k, { pace: v }) }} aria-label="Allure /500 m" /><span className="muted">/500 m</span>
      <span className="spacer" /><span className="num muted" aria-label="Durée du relais">{r.dur ? '= ' + fmt(r.dur) : ''}</span>
     </div>}
    </div>)}
    <div className="row-gap small">
      <button className="btn tinted small" style={{ borderRadius: 999 }} onClick={add}>+ Ajouter un relais</button>
      <span className="spacer" /><span className={'num ' + (Math.abs(left) > 0.5 ? (left < 0 ? 'bad' : 'warn') : 'good')}>{Math.abs(left) <= 0.5 ? 'Total ' + tot + ' ' + unit + ' ✓' : left > 0 ? 'Reste ' + left + ' ' + unit + ' à répartir' : 'Dépasse de ' + (-left) + ' ' + unit}</span>
    </div>
    {erg && rows.length > 0 && <div className="small" style={{ background: 'var(--glass)', borderRadius: 10, padding: 8 }}>
      Temps selon ce plan : <b className="num">{planned ? fmt(planned) : '—'}</b>{Math.abs(left) > 0.5 && planned ? <span className="muted"> (distance incomplète)</span> : ''}
      <div>Avec vos allures actuelles : <b className="num">{now ? fmt(now) : '—'}</b>{jj && weeks >= 1 ? <> · envisageable le jour J (≈ {Math.round(weeks)} sem. d’entraînement) : <b className="num">{fmt(jj)}</b></> : ''}</div>
      {planned && Math.abs(left) <= 0.5 && planned !== plan.obj[x.id] && <button className="btn plain small" style={{ padding: '4px 0' }} onClick={() => setObj(x.id, planned)}>Utiliser {fmt(planned)} comme objectif de l’atelier</button>}
    </div>}
  </div>
}

export function PlanEditor({ id, embedded }) {
  const { teams, reload, sessions, races } = useApp(), toast = useToast()
  const t = teams.find(x => x.id === id)
  const [plan, setPlan] = useState(() => normPlan(t && t.plan))
  const [open, setOpen] = useState(null)
  if (!t) return <Page back="#/equipe" title="Plan" />
  const nA = slotName(t, 'A'), nB = slotName(t, 'B')
  // Allures actuelles de chacun (ergos) et semaines avant la course du duo : estimation du temps envisageable le jour J
  const sl = slotsOf(t), prof = u => (t.members.find(m => m.user_id === u) || {}).profile || {}
  const statsOf = u => u ? fillStats(statsAt(u, sessions, plansOf(teams), null, todayISO())) : null
  const SA = statsOf(sl.A), SB = statsOf(sl.B)
  const paces = { ski: { A: paceOf(SA, 'ski', prof(sl.A).sex), B: paceOf(SB, 'ski', prof(sl.B).sex) }, row: { A: paceOf(SA, 'row', prof(sl.A).sex), B: paceOf(SB, 'row', prof(sl.B).sex) } }
  const slowRun = (() => { const L = [['A', SA], ['B', SB]].filter(([, S]) => S && S.pace > 0); if (!L.length) return null; const [w, S] = L.reduce((p, q) => q[1].pace > p[1].pace ? q : p); return { v: S.pace, n: (w === 'A' ? nA : nB).split(' ')[0] } })()
  const race = upcoming(races).find(r => r.team_id === t.id)
  const weeks = race ? Math.max(0, (Date.parse(race.race_date) - Date.now()) / (7 * 864e5)) : 0
  const setObj = (k, v) => { const s = parseT(v); if (!Number.isNaN(s) && s != null) setPlan(p => ({ ...p, obj: { ...p.obj, [k]: s } })) }
  const setRunAll = v => { const s = parseT(v); if (Number.isNaN(s) || s == null) return; setPlan(p => { const o = { ...p.obj }; for (let k = 1; k <= 8; k++) o['r' + k] = s; return { ...p, obj: o } }) }
  const setSt = (sid, patch) => setPlan(p => ({ ...p, strat: { ...p.strat, [sid]: { ...p.strat[sid], ...patch } } }))
  const total = SEGS.reduce((a, g) => a + (plan.obj[g.id] || 0), 0)
  // Répartition de chaque atelier selon les tranches saisies (part de A ; B = le reste)
  const shareA = sid => { const st = plan.strat[sid]; if (!st || !st.t || !st.t.length || !st.tot) return null; return st.t.reduce((a, r) => a + (r.w === 'A' ? (r.b - r.a) : 0), 0) / st.tot }
  const stTot = STATIONS.reduce((a, x) => a + (plan.obj[x.id] || 0), 0)
  const allA = stTot ? STATIONS.reduce((a, x) => a + (shareA(x.id) ?? 0.5) * (plan.obj[x.id] || 0), 0) / stTot : null
  const pct = v => Math.round(v * 100) + ' %'
  async function save() { await api.teams.update(t.id, { plan: { ...t.plan, ...plan } }); await reload(['teams']); toast('Plan enregistré'); if (!embedded) location.hash = '#/equipe/' + t.id }
  const body = <>
    {embedded && <div className="row-gap" style={{ marginBottom: 4 }}><b>Total visé {fmt(total)}</b><span className="spacer" /><button className="btn small" onClick={save}>Enregistrer</button></div>}
    <h2 className="sec">Courses et Rox</h2>
    <List>
      <Field label="Distance par course (entraînement)" sub="km"><input type="number" step="0.05" defaultValue={plan.runKm} onBlur={e => setPlan(p => ({ ...p, runKm: +e.target.value || 1 }))} /></Field>
      <Field label="Temps par course" sub={'appliqué aux 8 courses' + (slowRun ? ' · allure actuelle du duo ' + fmt(slowRun.v) + '/km (' + slowRun.n + ', le moins rapide)' : '')}><input {...TIME} defaultValue={fmt(plan.obj.r1)} onBlur={e => setRunAll(e.target.value)} /></Field>
      <Field label="Rox entrée (chaque)"><input {...TIME} defaultValue={fmt(plan.obj.ri1)} onBlur={e => { const s = parseT(e.target.value); if (s) setPlan(p => { const o = { ...p.obj }; for (let k = 1; k <= 8; k++) o['ri' + k] = s; return { ...p, obj: o } }) }} /></Field>
      <Field label="Rox sortie (chaque)"><input {...TIME} defaultValue={fmt(plan.obj.ro1)} onBlur={e => { const s = parseT(e.target.value); if (s) setPlan(p => { const o = { ...p.obj }; for (let k = 1; k <= 7; k++) o['ro' + k] = s; return { ...p, obj: o } }) }} /></Field>
    </List>
    <h2 className="sec">Courses une par une et tours de piste</h2>
    <p className="foot" style={{ marginTop: -4, marginBottom: 8 }}>Pour une course précise : temps de chaque course et longueur des tours (en mètres, ex. « 339, 482, 482 »). La montre fait alors pointer chaque tour avec son objectif.</p>
    <List>{[1, 2, 3, 4, 5, 6, 7, 8].map(k => { const id = 'r' + k, LT = lapTargets(plan, id)
      return <div className="row stack" key={id}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
          <b style={{ minWidth: 76 }}>Course {k}</b>
          <input {...TIME} key={'t' + plan.obj[id]} defaultValue={fmt(plan.obj[id])} onBlur={e => setObj(id, e.target.value)} style={{ width: 70 }} aria-label={'Temps course ' + k} />
          <input key={'l' + ((plan.laps || {})[id] || []).join()} defaultValue={((plan.laps || {})[id] || []).join(', ')} placeholder="tours (m)" inputMode="numeric" style={{ flex: 1, minWidth: 0 }} aria-label={'Tours course ' + k}
            onBlur={e => { const L = parseLaps(e.target.value); setPlan(p => { const laps = { ...(p.laps || {}) }; if (L) laps[id] = L; else delete laps[id]; return { ...p, laps } }) }} />
        </div>
        {LT && <span className="small muted">{LT.map((x, j) => 'T' + (j + 1) + ' ' + fmt(x)).join(' · ')}</span>}
      </div> })}</List>
    <h2 className="sec">Ateliers et relais</h2>
    <p className="foot" style={{ marginTop: -4, marginBottom: 8 }}><span className="dotA" />{nA} · <span className="dotB" />{nB}{allA != null ? <> · sur l’ensemble des ateliers (pondéré par leur durée) : <b>{nA} {pct(allA)}</b> / <b>{nB} {pct(1 - allA)}</b></> : ''}</p>
    <List>
      {STATIONS.map(x => { const st = plan.strat[x.id], rel = planRelays(plan, x.id); return <React.Fragment key={x.id}>
        <Row title={x.label} sub={<>{rel.map(r => (r.w === 'A' ? nA : nB) + ' ' + r.label).join(' · ')}{shareA(x.id) != null && <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <span style={{ flex: 1, height: 6, borderRadius: 99, overflow: 'hidden', display: 'flex', maxWidth: 220 }}><span style={{ width: pct(shareA(x.id)), background: COLORS.A }} /><span style={{ flex: 1, background: COLORS.B }} /></span>
            <span className="num" style={{ whiteSpace: 'nowrap' }}>{nA} {pct(shareA(x.id))} · {nB} {pct(1 - shareA(x.id))}</span></span>}</>} value={fmt(plan.obj[x.id])} onClick={() => setOpen(open === x.id ? null : x.id)} />
        {open === x.id && <StationRelays x={x} plan={plan} setSt={setSt} setObj={(sid, sec) => setPlan(p => ({ ...p, obj: { ...p.obj, [sid]: sec } }))} names={{ A: nA, B: nB }} paces={paces} weeks={weeks} />}
      </React.Fragment> })}
    </List>
    <div className="row-gap" style={{ marginTop: 10 }}>
      <button className="btn glass small" onClick={() => setPlan(p => ({ ...p, slots: { A: slotsOf(t).B, B: slotsOf(t).A } }))}><Icon name="swap" size={16} />Inverser A et B</button>
    </div>
    <p className="foot">Deux relais consécutifs du même athlète comptent pour un seul. Le plan sert au pointage (qui part) et au calcul des objectifs de chaque relais.</p>
    <button className="btn block" style={{ marginTop: 14 }} onClick={save}>Enregistrer le plan</button>
  </>
  if (embedded) return body
  return <Page back={'#/equipe/' + t.id} title="Plan du duo" subtitle={'Total visé ' + fmt(total)} actions={<button className="btn small" onClick={save}>Enregistrer</button>}>{body}</Page>
}
