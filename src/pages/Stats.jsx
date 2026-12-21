// Statistiques : tableau de bord personnalisable (tuiles chiffrées, pourcentages, graphiques).
// Chaque élément renvoie vers l'écran qui l'alimente. Le choix est enregistré par utilisateur (journal « dash »).
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sheet, List, Icon, Switch, Empty, useLoad, useToast } from '../ui.jsx'
import { LineChart, Bars, COLORS } from '../charts.jsx'
import { fmt, fd, frDate, todayISO, daysUntil, tone } from '../lib/hyrox.js'
import { summary } from '../lib/analyze.js'
import { normData } from '../lib/session.js'
import { isCustom, isPlanned, EX } from '../lib/custom.js'
import { sessionMinutes, sessionRPE, trainingLoad } from '../lib/load.js'
import { runKmOf, progressExercises, progressPoints } from '../lib/suivi.js'
import { addDays, mondayOf } from '../lib/plan.js'
import { sleepStats, fmtH } from '../lib/sleep.js'
import { gaps as dietGaps } from '../lib/diet.js'
import { plansOf, upcoming, mainRace, isAthlete, activeTeams, KIND, isDuo } from './common.js'
import { useTodayPlan } from './Plan.jsx'

const n1 = v => v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',')
const pct = v => v == null ? '—' : Math.round(v * 100) + ' %'

// Catalogue : type 'tile' (chiffre), 'pct' (pourcentage avec jauge), 'chart' (graphique pleine largeur)
// need : données à charger (santé : seulement avec l'accord « Données de santé »)
export const WIDGETS = [
  { id: 'race', type: 'tile', label: 'Prochaine course', src: 'Plan › Courses' },
  { id: 'sessions30', type: 'tile', label: 'Séances (30 jours)', src: 'Plan › Historique' },
  { id: 'volweek', type: 'tile', label: 'Volume de la semaine', src: 'Progrès › Suivi' },
  { id: 'km30', type: 'tile', label: 'Kilomètres courus (30 jours)', src: 'Progrès › Suivi' },
  { id: 'bestsim', type: 'tile', label: 'Meilleur Hyrox ou simulation', src: 'Séance' },
  { id: 'lastsim', type: 'tile', label: 'Dernière simulation vs objectif', src: 'Séance' },
  { id: 'duobest', type: 'tile', label: 'Meilleur temps du duo', src: 'Duo' },
  { id: 'load', type: 'tile', label: 'Charge des 7 derniers jours', src: 'Progrès › Suivi' },
  { id: 'rpe', type: 'tile', label: 'Ressenti moyen (7 jours)', src: 'Progrès › Suivi' },
  { id: 'sleep', type: 'tile', label: 'Sommeil moyen (7 nuits)', src: 'Santé › Sommeil', need: 'sleep' },
  { id: 'rhr', type: 'tile', label: 'FC au repos', src: 'Santé › Forme', need: 'vitals' },
  { id: 'weight', type: 'tile', label: 'Poids', src: 'Santé › Poids', need: 'weight' },
  { id: 'adh', type: 'pct', label: 'Assiduité au plan', src: 'Plan' },
  { id: 'planprog', type: 'pct', label: 'Plan réalisé', src: 'Plan' },
  { id: 'week', type: 'pct', label: 'Séances de la semaine', src: 'Plan' },
  { id: 'sleepok', type: 'pct', label: 'Nuits à l’objectif (7 j)', src: 'Santé › Sommeil', need: 'sleep' },
  { id: 'prot', type: 'pct', label: 'Protéines couvertes', src: 'Nutrition', need: 'diet' },
  { id: 'c-vol', type: 'chart', label: 'Volume par semaine', src: 'Progrès › Suivi' },
  { id: 'c-km', type: 'chart', label: 'Kilomètres par semaine', src: 'Progrès › Suivi' },
  { id: 'c-sim', type: 'chart', label: 'Temps des Hyrox et simulations', src: 'Plan › Historique' },
  { id: 'c-rpe', type: 'chart', label: 'Ressenti par semaine', src: 'Progrès › Suivi' },
  { id: 'c-ex', type: 'chart', label: 'Progression de mon exercice principal', src: 'Progrès › Suivi' },
  { id: 'c-sleep', type: 'chart', label: 'Sommeil (14 nuits)', src: 'Santé › Sommeil', need: 'sleep' },
  { id: 'c-weight', type: 'chart', label: 'Poids', src: 'Santé › Poids', need: 'weight' },
]
const W_BY = Object.fromEntries(WIDGETS.map(w => [w.id, w]))
export const DEFAULT_DASH = ['race', 'sessions30', 'volweek', 'km30', 'adh', 'week', 'c-vol', 'c-sim']
const TYPES = [['tile', 'Chiffres'], ['pct', 'Pourcentages'], ['chart', 'Graphiques']]

/** Données calculées une fois pour tous les éléments affichés */
function useStatsData(ids) {
  const { profile, sessions, teams, races, settings } = useApp()
  const health = !!profile.consent_health, needs = new Set(ids.map(id => (W_BY[id] || {}).need).filter(Boolean))
  const j = k => useLoad(() => (health || k === 'diet') && needs.has(k) ? api.journal.list(k) : [], [needs.has(k)])
  const sleep = j('sleep'), vitals = j('vitals'), weight = j('weight'), diet = j('diet')
  const tp = useTodayPlan()
  const today = todayISO(), uid = profile.id
  return useMemo(() => {
    const plans = plansOf(teams)
    const mine = sessions.filter(s => isAthlete(s, uid) && !isPlanned(s) && !(s.data && s.data.stretch))
    const since = d => mine.filter(s => s.session_date > addDays(today, -d) && s.session_date <= today)
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(today), -7 * (7 - i)))
    const inWeek = ws => mine.filter(s => s.session_date >= ws && s.session_date < addDays(ws, 7))
    const sims = mine.filter(s => !isCustom(s)).map(s => ({ s, sum: summary(s, s.plan || plans[s.team_id]) })).filter(x => x.sum.complete).sort((a, b) => a.s.session_date.localeCompare(b.s.session_date))
    const team = activeTeams(teams, uid).filter(isDuo)[0]
    const tSims = team ? sessions.filter(s => s.team_id === team.id && !isCustom(s)).map(s => ({ s, sum: summary(s, s.plan || team.plan) })).filter(x => x.sum.complete) : []
    const target = settings.sleepTarget || 480
    const nights = (sleep.data || []).filter(e => e.day > addDays(today, -7) && e.data && e.data.asleep > 0)
    const exs = progressExercises(mine), ex = exs[0]
    return {
      today, mine, since, weeks, inWeek, sims, team, tSims, tp, target, nights,
      next: upcoming(races)[0], main: mainRace(races), load: trainingLoad(sessions, uid),
      sleepSt: sleepStats(sleep.data || [], { target }), sleepAll: sleep.data || [],
      vitals: (vitals.data || []).filter(e => e.data && e.data.rhr != null), weights: (weight.data || []).filter(e => e.data && e.data.kg),
      diet: (diet.data || [])[0] ? dietGaps(diet.data[0].data, profile, 'entrainement') : null,
      ex, exPts: ex ? progressPoints(mine, ex) : null, uid,
    }
  }, [sessions, teams, races, sleep.data, vitals.data, weight.data, diet.data, tp && tp.prog, settings.sleepTarget])
}

/** Contenu de chaque élément : { v, d, tone, href, frac (pct), chart (graphique) } */
function render(id, D) {
  const wk = D.weeks.map(ws => ({ ws, label: frDate(ws).slice(0, 5), S: D.inWeek(ws) }))
  switch (id) {
    case 'race': return D.next ? { v: daysUntil(D.next.race_date) === 0 ? 'Jour J' : 'J−' + daysUntil(D.next.race_date), d: D.next.name + (D.next.goal_seconds ? ' · objectif ' + fmt(D.next.goal_seconds) : ''), href: '#/course/' + D.next.id } : { v: '—', d: 'aucune course prévue', href: '#/plan/courses' }
    case 'sessions30': { const L = D.since(30); return { v: L.length, d: n1(L.reduce((a, s) => a + sessionMinutes(s), 0) / 60) + ' h au total', href: '#/plan/historique' } }
    case 'volweek': { const L = D.inWeek(mondayOf(D.today)); return { v: n1(L.reduce((a, s) => a + sessionMinutes(s), 0) / 60) + ' h', d: L.length + ' séance' + (L.length > 1 ? 's' : ''), href: '#/progres' } }
    case 'km30': { const km = D.since(30).reduce((a, s) => a + runKmOf(s), 0); return { v: n1(km) + ' km', d: n1(km / 30 * 7) + ' km par semaine', href: '#/progres' } }
    case 'bestsim': { if (!D.sims.length) return { v: '—', d: 'aucun Hyrox complet', href: '#/plan/historique' }; const b = D.sims.reduce((a, x) => x.sum.all.t < a.sum.all.t ? x : a); return { v: fmt(b.sum.all.t), d: KIND[b.s.kind] + ' · ' + frDate(b.s.session_date), href: '#/seance/' + b.s.id + '/stats' } }
    case 'lastsim': { const L = D.sims[D.sims.length - 1]; if (!L) return { v: '—', d: 'aucune simulation', href: '#/plan/historique' }; const g = D.main && D.main.goal_seconds; return { v: fmt(L.sum.all.t), d: g ? fd(L.sum.all.t - g) + ' vs objectif ' + fmt(g) : frDate(L.s.session_date), tone: g ? tone(L.sum.all.t - g) : '', href: '#/seance/' + L.s.id + '/stats' } }
    case 'duobest': { if (!D.team) return { v: '—', d: 'pas de duo', href: '#/equipe' }; if (!D.tSims.length) return { v: '—', d: D.team.name + ' · aucun Hyrox complet', href: '#/equipe' }; const b = D.tSims.reduce((a, x) => x.sum.all.t < a.sum.all.t ? x : a); return { v: fmt(b.sum.all.t), d: D.team.name + ' · ' + frDate(b.s.session_date), href: '#/equipe' } }
    case 'load': return { v: D.load.ratio != null && D.load.chronic > 30 ? n1(D.load.ratio) + ' ×' : Math.round(D.load.acute) + ' pts', d: D.load.ratio != null && D.load.chronic > 30 ? 'votre moyenne des 4 semaines' : D.load.n7 + ' séance(s) sur 7 jours', tone: D.load.ratio > 1.5 ? 'bad' : '', href: '#/progres' }
    case 'rpe': { const r = D.since(7).map(s => sessionRPE(s, D.uid)).filter(v => v != null); return { v: r.length ? n1(r.reduce((a, b) => a + b, 0) / r.length) + '/10' : '—', d: r.length ? r.length + ' séance(s) notée(s)' : 'aucun ressenti noté', href: '#/progres' } }
    case 'sleep': return { v: D.sleepSt ? fmtH(D.sleepSt.avg) : '—', d: D.sleepSt ? 'objectif ' + fmtH(D.target) : 'aucune nuit sur 7 jours', tone: D.sleepSt && D.sleepSt.avg < 420 ? 'bad' : '', href: '#/moi/sante?t=sommeil' }
    case 'rhr': { const L = D.vitals, e = L[0]; if (!e) return { v: '—', d: 'synchro Santé', href: '#/moi/sante?t=forme' }; const xs = L.slice(1, 29).map(x => x.data.rhr), avg = xs.length >= 3 ? xs.reduce((a, b) => a + b, 0) / xs.length : null; return { v: e.data.rhr + ' bpm', d: avg ? 'moyenne ' + Math.round(avg) + ' bpm' : frDate(e.day), tone: avg && e.data.rhr >= avg + 4 ? 'bad' : '', href: '#/moi/sante?t=forme' } }
    case 'weight': { const L = [...D.weights].sort((a, b) => a.day.localeCompare(b.day)), e = L[L.length - 1]; if (!e) return { v: '—', d: 'aucune pesée', href: '#/moi/sante?t=poids' }; const o = L.find(x => x.day >= addDays(D.today, -30)); const dd = o && o !== e ? e.data.kg - o.data.kg : null; return { v: n1(e.data.kg) + ' kg', d: dd != null ? (dd > 0 ? '+' : '') + n1(dd) + ' kg sur 30 jours' : frDate(e.day), href: '#/moi/sante?t=poids' } }
    case 'adh': { const p = D.tp && D.tp.prog; return { frac: p && p.adh, d: p ? p.doneAll + ' séances du plan faites' : 'pas de plan actif', href: '#/plan' } }
    case 'planprog': { const p = D.tp && D.tp.prog; return { frac: p && p.total ? p.doneAll / p.total : null, d: p ? p.doneAll + '/' + p.total + (D.tp.extrasAll ? ' + ' + D.tp.extrasAll + ' en plus' : '') : 'pas de plan actif', href: '#/plan' } }
    case 'week': { if (!D.tp) return { frac: null, d: 'pas de plan actif', href: '#/plan' }; const w = D.tp.week.days.filter(d => d.key !== 'repos'), done = w.filter(d => D.tp.doneOn(d.date)).length; return { frac: w.length ? done / w.length : null, d: done + '/' + w.length + ' séances prévues', href: '#/plan' } }
    case 'sleepok': { const n = D.nights.length, ok = D.nights.filter(e => e.data.asleep + (+e.data.nap || 0) >= D.target - 15).length; return { frac: n ? ok / n : null, d: n ? ok + '/' + n + ' nuits à ' + fmtH(D.target) : 'aucune nuit notée', href: '#/moi/sante?t=sommeil' } }
    case 'prot': { const g = D.diet && D.diet.find(x => x.k === 'p'); return { frac: g ? Math.min(1.5, g.ratio) : null, d: g ? Math.round(g.have) + ' g / ' + Math.round(g.need) + ' g par jour' : 'décrivez votre alimentation', href: '#/moi/nutrition' } }
    case 'c-vol': return { href: '#/progres', chart: <Bars items={wk.map(w => ({ label: w.label, v: w.S.reduce((a, s) => a + sessionMinutes(s), 0) / 60 }))} fmtV={v => n1(v) + ' h'} /> }
    case 'c-km': return { href: '#/progres', chart: <Bars items={wk.map(w => ({ label: w.label, v: w.S.reduce((a, s) => a + runKmOf(s), 0) }))} fmtV={v => n1(v) + ' km'} color={COLORS.C} /> }
    case 'c-rpe': return { href: '#/progres', chart: <Bars items={wk.map(w => { const r = w.S.map(s => sessionRPE(s, D.uid)).filter(v => v != null); return { label: w.label, v: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null } })} fmtV={n1} color="#ff9f0a" /> }
    case 'c-sim': return D.sims.length > 1 ? { href: '#/plan/historique', chart: <LineChart height={150} series={[{ color: COLORS.A, width: 2.5, dots: true, pts: D.sims.map((x, i) => [i, x.sum.all.t]) }]} xFmt={v => { const x = D.sims[Math.round(v)]; return x ? frDate(x.s.session_date).slice(0, 5) : '' }} yFmt={v => fmt(v)} invert /> }
      : { href: '#/plan/historique', empty: D.sims.length ? 'Un seul Hyrox complet (' + fmt(D.sims[0].sum.all.t) + ') : la courbe apparaît au deuxième.' : 'Aucun Hyrox ni simulation complet pour l’instant.' }
    case 'c-ex': { const P = D.exPts; if (!P || P.pts.length < 2) return { href: '#/progres', empty: 'Pas encore assez de mesures sur un même exercice.' }; return { href: '#/progres', sub: ((EX[D.ex] || {}).label || D.ex) + ' · ' + P.unit, chart: <LineChart height={150} invert={P.better === 'down'} series={[{ color: COLORS.A, width: 2.5, dots: true, pts: P.pts.map(([, v], i) => [i, v]) }]} xFmt={v => { const p = P.pts[Math.round(v)]; return p ? frDate(p[0]).slice(0, 5) : '' }} yFmt={v => P.time ? fmt(v) : Math.round(v)} /> } }
    case 'c-sleep': { const items = Array.from({ length: 14 }, (_, i) => { const iso = addDays(D.today, i - 13), e = D.sleepAll.find(x => x.day === iso); return { label: iso.slice(8, 10), v: e && e.data.asleep ? (e.data.asleep + (+e.data.nap || 0)) / 60 : null } }); return items.some(x => x.v) ? { href: '#/moi/sante?t=sommeil', chart: <Bars items={items} target={D.target / 60} low={7} fmtV={v => fmtH(v * 60)} color="#5e5ce6" /> } : { href: '#/moi/sante?t=sommeil', empty: 'Aucune nuit enregistrée sur 14 jours.' } }
    case 'c-weight': { const L = [...D.weights].sort((a, b) => a.day.localeCompare(b.day)).slice(-30); if (L.length < 2) return { href: '#/moi/sante?t=poids', empty: 'Il faut au moins deux pesées.' }; const t0 = Date.parse(L[0].day); return { href: '#/moi/sante?t=poids', chart: <LineChart height={150} series={[{ color: '#ff375f', dots: true, pts: L.map(e => [(Date.parse(e.day) - t0) / 864e5, e.data.kg]) }]} xFmt={v => frDate(new Date(t0 + v * 864e5).toISOString().slice(0, 10)).slice(0, 5)} yFmt={v => v.toFixed(1).replace('.', ',')} /> } }
    default: return null
  }
}

function Widget({ w, D }) {
  const r = render(w.id, D); if (!r) return null
  if (w.type === 'chart') return <a href={r.href} className="glass card stat-chart" style={{ display: 'block', color: 'inherit' }}>
    <div className="row-gap small"><b>{w.label}</b><span className="spacer" /><Icon name="chev" size={14} className="chev" /></div>
    {r.sub && <div className="tiny muted">{r.sub}</div>}
    {r.chart || <div className="small muted" style={{ padding: '12px 0' }}>{r.empty}</div>}
  </a>
  if (w.type === 'pct') { const f = r.frac; return <a href={r.href} className="glass stat-tile" style={{ color: 'inherit' }}>
    <span className="k">{w.label}</span><span className="v num">{pct(f)}</span>
    <span className="bar"><i style={{ width: Math.min(100, (f || 0) * 100) + '%', background: f == null ? 'transparent' : f >= 0.8 ? 'var(--good)' : f >= 0.5 ? 'var(--warn)' : 'var(--bad)' }} /></span>
    <span className="d">{r.d}</span></a> }
  return <a href={r.href} className="glass stat-tile" style={{ color: 'inherit' }}>
    <span className="k">{w.label}</span><span className={'v num ' + (r.tone || '')}>{r.v}</span><span className="d">{r.d}</span></a>
}

export function StatsPage() {
  const { profile } = useApp(), toast = useToast()
  const J = useLoad(() => api.journal.list('dash'), [])
  const row = (J.data || [])[0]
  const [local, setLocal] = useState(null)
  const ids0 = local || (row && row.data && row.data.ids) || DEFAULT_DASH
  const ids = ids0.filter(id => W_BY[id] && (!W_BY[id].need || W_BY[id].need === 'diet' || profile.consent_health))
  const D = useStatsData(ids)
  const [edit, setEdit] = useState(false)
  async function save(next) {
    setLocal(next)
    try { if (row) await api.journal.update(row.id, { data: { ids: next } }); else { await api.journal.add({ kind: 'dash', day: todayISO(), data: { ids: next } }); J.reload() } }
    catch (e) { toast('Enregistrement impossible : ' + e.message) }
  }
  // Rendu par groupes consécutifs : les tuiles se rangent en grille, les graphiques en pleine largeur
  const groups = []; ids.forEach(id => { const w = W_BY[id], small = w.type !== 'chart', g = groups[groups.length - 1]; if (small && g && g.small) g.L.push(w); else groups.push({ small, L: [w] }) })
  return <Page title="Statistiques" subtitle="Vos chiffres clés, à votre façon. Touchez une statistique pour ouvrir l’écran qui l’alimente."
    actions={<button className="btn glass small" onClick={() => setEdit(true)}><Icon name="gear" size={14} />Personnaliser</button>}>
    {J.loading ? <p className="muted">Chargement…</p> : !ids.length ? <div className="glass card"><Empty icon="chart">Aucune statistique choisie.</Empty><button className="btn block" onClick={() => setEdit(true)}>Choisir mes statistiques</button></div>
      : groups.map((g, k) => g.small ? <div key={k} className="stat-grid">{g.L.map(w => <Widget key={w.id} w={w} D={D} />)}</div> : <Widget key={k} w={g.L[0]} D={D} />)}
    <button className="btn glass block small" style={{ marginTop: 12 }} onClick={() => setEdit(true)}><Icon name="gear" size={16} />Choisir et ordonner mes statistiques</button>
    {edit && <DashEditor ids={ids} health={!!profile.consent_health} onSave={save} onClose={() => setEdit(false)} />}
  </Page>
}

function DashEditor({ ids, health, onSave, onClose }) {
  const [L, setL] = useState(ids)
  const toggle = id => setL(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id])
  const move = (id, d) => setL(x => { const i = x.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= x.length) return x; const y = [...x]; [y[i], y[j]] = [y[j], y[i]]; return y })
  return <Sheet title="Mes statistiques" onClose={onClose} footer={<button className="btn block" onClick={() => { onSave(L); onClose() }}>Enregistrer</button>}>
    {L.length > 0 && <><h2 className="sec" style={{ marginTop: 0 }}>Affichées, dans cet ordre</h2>
      <List>{L.map((id, k) => <div className="row" key={id}><span className="label"><span className="t">{W_BY[id].label}</span><span className="s">{TYPES.find(t => t[0] === W_BY[id].type)[1]} · {W_BY[id].src}</span></span>
        <button className="icon-btn" aria-label="Monter" disabled={k === 0} onClick={() => move(id, -1)} style={{ width: 32, height: 32 }}><Icon name="chev" size={16} style={{ transform: 'rotate(-90deg)' }} /></button>
        <button className="icon-btn" aria-label="Descendre" disabled={k === L.length - 1} onClick={() => move(id, 1)} style={{ width: 32, height: 32 }}><Icon name="chev" size={16} style={{ transform: 'rotate(90deg)' }} /></button>
        <button className="icon-btn" aria-label="Retirer" onClick={() => toggle(id)} style={{ width: 32, height: 32, color: 'var(--bad)' }}><Icon name="close" size={14} /></button></div>)}</List></>}
    {TYPES.map(([t, title]) => { const A = WIDGETS.filter(w => w.type === t && !L.includes(w.id)); return A.length ? <React.Fragment key={t}><h2 className="sec">Ajouter : {title.toLowerCase()}</h2>
      <List>{A.map(w => { const off = w.need && w.need !== 'diet' && !health; return <div className="row" key={w.id}><span className="label"><span className="t">{w.label}</span><span className="s">{off ? 'Activez « Données de santé » dans les réglages' : 'Depuis ' + w.src}</span></span>
        <Switch checked={false} onChange={() => !off && toggle(w.id)} label={'Afficher ' + w.label} /></div> })}</List></React.Fragment> : null })}
    <button className="btn plain small" style={{ marginTop: 10 }} onClick={() => setL(DEFAULT_DASH)}>Revenir à la sélection par défaut</button>
  </Sheet>
}
