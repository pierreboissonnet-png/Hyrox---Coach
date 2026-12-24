// Mode « jour de course » (version 2.2) : horaire de vague, déroulé minuté (réveil, repas, échauffement),
// plan de passage, nutrition avant et pendant la course, sac de mission Hurricane Heat, puis bilan à l'arrivée.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Empty, Icon, useToast } from '../ui.jsx'
import { SEGS, fmt, frDate, daysUntil, normPlan, todayISO } from '../lib/hyrox.js'
import { formatInfo, isHyroxLike, VARIANTS, blockLabel } from '../lib/formats.js'
import { emptyCustom } from '../lib/custom.js'
import { RACE_TYPE } from './common.js'
import { useSoloPlan } from './SoloPlan.jsx'

const KEY = id => 'hx-raceday-' + id
const loadL = id => { try { return JSON.parse(localStorage.getItem(KEY(id)) || '{}') } catch { return {} } }
const hm = (base, min) => { if (!base) return '—'; const [h, m] = base.split(':').map(Number); const t = ((h * 60 + m + min) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') }

/** Durée prévue (s) : objectif, sinon Hurricane Heat, sinon distance × allure, sinon somme du plan */
export function expectedDuration(r, planTotal) {
  if (r.goal_seconds) return r.goal_seconds
  const V = (VARIANTS[r.sport] || []).find(v => v.id === r.variant)
  if (V && V.hh) return V.hh * 3600
  const km = r.km || (V && V.km); if (km) return km * (r.sport === 'trail' ? 480 : 330) + (r.dplus || 0) * 0.6
  return planTotal || 5400
}

/** Repères de nutrition (g/kg, g/h, ml/h) selon le poids et la durée ; repères généraux, pas un avis médical */
export function nutrition(kg, dur, hh) {
  const w = kg || 70, h = dur / 3600, long = dur >= 75 * 60
  const load = long ? { days: 3, gkg: hh ? 9 : 8 } : { days: 1, gkg: 6 }
  const during = dur < 60 * 60 ? { carbs: 0, water: '150 à 250 ml si besoin', sodium: 0 }
    : dur < 150 * 60 ? { carbs: '30 à 60', water: '400 à 600', sodium: '300 à 500' }
    : { carbs: '60 à 90', water: '500 à 750', sodium: '400 à 700' }
  return { w, h, load: { ...load, grams: Math.round(load.gkg * w / 10) * 10 }, breakfast: { grams: Math.round(w * (long ? 2 : 1.5) / 10) * 10, when: long ? 3 : 2.5 }, during,
    total: dur >= 60 * 60 ? { carbs: Math.round((dur < 150 * 60 ? 45 : 75) * h / 10) * 10, water: Math.round((dur < 150 * 60 ? 0.5 : 0.6) * h * 10) / 10 } : null }
}

const HH_BAG = ['Sac à dos 20 à 30 L', 'Poche à eau 2 à 3 L', 'Lampe frontale + piles de rechange', 'Couverture de survie', 'Gilet ou brassard réfléchissant', 'Ruban adhésif (duct tape)', 'Carnet étanche et crayon', 'Pièce d’identité et dossard', 'Nourriture pour ' + 'la durée (barres, purées, salé)', 'Électrolytes / pastilles de sel', 'Vêtements de rechange dans un sac étanche', 'Gants et bonnet', 'Pansements, crème anti-frottement', 'Matériel imposé par l’organisation (vérifier la liste reçue)']
const HH_SESSIONS = [
  ['Ruck de nuit', [{ ex: 'ruck', name: '', sets: 1, rest: 0, w: 'A', target: { time: 7200 }, note: 'sac lesté 10 à 15 kg, frontale, de nuit' }]],
  ['Portés en équipe', [{ type: 'group', fmt: 'circuit', rounds: 4, rest: 120, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A', items: [{ ex: 'farm', name: '', target: { meters: 200 }, note: '' }, { ex: 'sbclean', name: '', target: { reps: 15 }, note: '' }, { ex: 'burpee', name: '', target: { reps: 20 }, note: '' }] }]],
  ['Endurance mentale', [{ ex: 'burpee', name: '', sets: 1, rest: 0, w: 'A', target: { reps: 100 }, note: 'pour le temps, sans regarder la montre' }, { ex: 'plank', name: '', sets: 3, rest: 60, w: 'A', target: { time: 120 }, note: '' }, { ex: 'ruck', name: '', sets: 1, rest: 0, w: 'A', target: { time: 3600 }, note: 'marche lestée après la fatigue' }]],
]
const WARMUP = [
  { ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: 300 }, note: 'footing très facile' },
  { ex: 'mobility', name: '', sets: 1, rest: 0, w: 'A', target: { time: 300 }, note: 'chevilles, hanches, épaules' },
  { ex: 'run', name: '', sets: 3, rest: 40, w: 'A', target: { meters: 100 }, note: 'accélérations progressives' },
  { ex: 'burpee', name: '', sets: 1, rest: 0, w: 'A', target: { reps: 5 }, note: 'activation' },
]
function prefill(blocks, title) { localStorage.setItem('hx-prefill', JSON.stringify({ blocks, title })); location.hash = '#/seance/specifique' }

export default function RaceDay({ id }) {
  const { races, teams, profile, user, sessions, reload } = useApp(), toast = useToast()
  const r = races.find(x => x.id === id)
  const [L, setL0] = useState(() => loadL(id)), setL = p => { const n = { ...L, ...p }; setL0(n); try { localStorage.setItem(KEY(id), JSON.stringify(n)) } catch {} }
  const solo = useSoloPlan()
  const team = r && r.team_id ? teams.find(t => t.id === r.team_id) : null
  const plan = useMemo(() => normPlan((team && team.plan) || (solo.data && solo.data.plan) || null), [team, solo.data])
  if (!r) return <Page back="#/plan/courses" title="Jour de course"><Empty icon="flag">Course introuvable.</Empty></Page>
  const d = daysUntil(r.race_date), hy = isHyroxLike(r), F = formatInfo(r)
  const V = (VARIANTS[r.sport] || []).find(v => v.id === r.variant), hh = !!(V && V.hh)
  // Plan de passage : objectifs du plan, recalés sur l'objectif de la course s'il existe
  const planTotal = SEGS.reduce((a, g) => a + (+plan.obj[g.id] || 0), 0)
  const k = hy && r.goal_seconds && planTotal ? r.goal_seconds / planTotal : 1
  const dur = expectedDuration(r, hy ? planTotal * k : null), N = nutrition(profile.weight_kg, dur, hh)
  const wave = L.wave || ''
  const done = sessions.filter(s => s.session_date === r.race_date && s.kind === 'course' && Object.values(s.athletes || {}).includes(profile.id))
  async function startChrono() {
    if (!(r.blocks && r.blocks.length)) { location.hash = '#/seance/nouvelle'; return }
    try { const s = await api.sessions.save({ owner: user.id, team_id: null, kind: 'course', session_date: todayISO(), name: r.name, athletes: { A: user.id, B: null }, names: { A: profile.display_name, B: null }, data: emptyCustom(r.blocks, r.name) })
      await reload(['sessions']); location.hash = '#/seance/' + s.id + '/chrono' } catch (e) { toast(e.message) }
  }
  const T = [[-210, 'Réveil', 'Hydratation : un grand verre d’eau'], [-180, 'Petit-déjeuner', `Riche en glucides, pauvre en fibres et en graisses : environ ${N.breakfast.grams} g de glucides (pain, riz, banane, miel)`],
    [-90, 'Arrivée sur place', 'Retrait du dossard, repérage de la zone et des toilettes'], [-60, 'Collation', 'Banane ou barre (≈ 30 g de glucides), quelques gorgées d’eau'],
    [-30, 'Échauffement', '15 min : footing, mobilité, accélérations'], [-10, 'Sas de départ', 'Dernière gorgée, respiration lente, plan en tête'], [0, 'Départ', hy ? 'Première course sans s’emballer : 5 à 10 s plus lent que l’allure cible' : 'Partir prudemment, accélérer dans le dernier tiers']]
  return <Page back={'#/course/' + id} title="Jour de course" subtitle={r.name + ' · ' + frDate(r.race_date) + ' · ' + RACE_TYPE(r)}>
    <div className="card" style={{ background: '#11151c', color: '#fff', borderRadius: 22, marginTop: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1 }}><div className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', color: '#ffb340' }}>{d > 0 ? 'J-' + d : d === 0 ? 'C’EST AUJOURD’HUI' : 'COURSE TERMINÉE'}</div>
        <div style={{ fontWeight: 800, fontSize: 19 }}>{r.name}</div><div className="small" style={{ color: '#b7bfcc' }}>Durée prévue ≈ {fmt(dur)}{r.goal_seconds ? ' (objectif)' : ''}</div></div>
      <label className="small" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>Vague<input type="time" value={wave} onChange={e => setL({ wave: e.target.value })} style={{ background: '#2a3140', color: '#fff', border: 0, borderRadius: 8, padding: '6px 8px', font: 'inherit' }} /></label>
    </div>

    {d >= 0 && <Sec title="Déroulé de la journée" foot={wave ? null : 'Indiquez l’heure de votre vague pour obtenir les horaires.'}>
      <List>{T.map(([m, t, s]) => <div className="row" key={t} style={{ gap: 12 }}><b className="num" style={{ width: 48, color: m === 0 ? 'var(--accent)' : 'inherit' }}>{hm(wave, m)}</b><span className="label"><span className="t">{t}</span><span className="s">{s}</span></span></div>)}</List>
      <div className="row-gap" style={{ marginTop: 8 }}>
        <button className="btn glass" style={{ flex: 1 }} onClick={() => prefill(WARMUP, 'Échauffement course')}><Icon name="timer" size={16} />Échauffement</button>
        <button className="btn" style={{ flex: 1 }} onClick={startChrono}><Icon name="play" size={16} />Chrono de la course</button>
      </div>
    </Sec>}

    {hy && planTotal > 0 && <Sec title="Plan de passage" foot={k !== 1 ? 'Objectifs du plan recalés sur l’objectif de la course (' + fmt(r.goal_seconds) + ').' : 'Objectifs du plan de course' + (team ? ' du duo.' : '.')}>
      <div className="glass card scroll-x"><table className="tbl"><thead><tr><th>Segment</th><th className="r">Objectif</th><th className="r">Passage</th></tr></thead><tbody>
        {(() => { let c = 0; return SEGS.filter(g => g.type !== 'rox').map(g => { const i = SEGS.indexOf(g); const seg = SEGS.slice(0, i + 1).reduce((a, x) => a + (+plan.obj[x.id] || 0) * k, 0); const own = (+plan.obj[g.id] || 0) * k; c = seg
          return <tr key={g.id} className={g.type}><td>{g.label}</td><td className="r num">{fmt(own)}</td><td className="r num"><b>{fmt(c)}</b></td></tr> }) })()}
      </tbody></table></div>
    </Sec>}

    {r.blocks && r.blocks.length > 0 && <Sec title="Format de la course"><List>{r.blocks.map((b, i) => <div className="row" key={i}><b className="num" style={{ width: 24 }}>{i + 1}</b><span className="label"><span className="t">{blockLabel(b)}</span>{b.note && <span className="s">{b.note}</span>}</span></div>)}</List></Sec>}

    <Sec title="Nutrition" foot="Repères généraux pour sportifs, à tester à l’entraînement avant la course ; ce n’est pas un avis médical.">
      <List>
        <div className="row"><span className="label"><span className="t">{N.load.days > 1 ? 'J-3 à J-1 : recharge en glucides' : 'Veille : repas riche en glucides'}</span><span className="s">≈ {N.load.gkg} g/kg par jour, soit {N.load.grams} g de glucides pour {N.w} kg (pâtes, riz, pain, pommes de terre, fruits) ; moins de fibres la veille</span></span></div>
        <div className="row"><span className="label"><span className="t">Matin</span><span className="s">{N.breakfast.grams} g de glucides {N.breakfast.when} h avant le départ</span></span></div>
        <div className="row"><span className="label"><span className="t">Pendant</span><span className="s">{N.during.carbs ? `${N.during.carbs} g de glucides par heure, ${N.during.water} ml d’eau par heure, ${N.during.sodium} mg de sodium par heure` : 'Eau selon la soif ; pas besoin de glucides sur un effort de moins d’une heure'}</span></span></div>
        {N.total && <div className="row"><span className="label"><span className="t">Sur toute la course</span><span className="s">≈ {N.total.carbs} g de glucides et {String(N.total.water).replace('.', ',')} L d’eau{hh ? ', avec un en-cas salé toutes les 2 à 3 h' : ''}</span></span></div>}
        <div className="row"><span className="label"><span className="t">Après</span><span className="s">Dans l’heure : glucides + 20 à 30 g de protéines, et réhydratation (1,5 × le poids perdu)</span></span></div>
      </List>
    </Sec>

    {hh && <Sec title="Sac de mission" foot="Cochez au fur et à mesure ; la liste est gardée sur cet appareil.">
      <List>{HH_BAG.map(x => { const on = !!(L.bag || {})[x]; return <label className="row" key={x} style={{ gap: 10, cursor: 'pointer' }}><input type="checkbox" checked={on} onChange={e => setL({ bag: { ...(L.bag || {}), [x]: e.target.checked } })} style={{ width: 20, height: 20 }} /><span className="label"><span className="t" style={{ textDecoration: on ? 'line-through' : 'none' }}>{x}</span></span></label> })}</List>
      <div className="small muted" style={{ margin: '8px 4px' }}>{Object.values(L.bag || {}).filter(Boolean).length}/{HH_BAG.length} prêts</div>
      <h2 className="sec">Séances spéciales Hurricane Heat</h2>
      <List>{HH_SESSIONS.map(([t, b]) => <Row key={t} icon="bolt" color="#a34d00" title={t} sub={b.map(blockLabel).join(' · ')} onClick={() => prefill(b, t)} />)}</List>
    </Sec>}

    {d < 0 && <Sec title="Bilan">
      {done.length ? <List>{done.map(s => <Row key={s.id} icon="timer" color="#30d158" title={s.name} sub="Temps, écarts au plan et analyse du coach" href={'#/seance/' + s.id + '/stats'} />)}
        {hy && done.map(s => <Row key={s.id + 'o'} icon="flag" color="#ff9f0a" title="Recaler avec les temps officiels" sub="Onglet Temps de la séance" href={'#/seance/' + s.id + '/temps'} />)}</List>
        : <div className="glass card small muted">Aucune séance « course » enregistrée ce jour-là. Saisissez votre résultat dans la fiche de la course, ou créez la séance avec « Hyrox déjà fait ».</div>}
      {!r.result_seconds && <p className="foot">Pensez à saisir votre temps final dans la fiche de la course (Modifier).</p>}
    </Sec>}
  </Page>
}
