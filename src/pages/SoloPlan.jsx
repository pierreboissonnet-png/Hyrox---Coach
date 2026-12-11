// Plan de course SOLO : objectif de temps par course, Rox et atelier, pour mes Hyrox en solo.
// Enregistré dans mon journal privé (kind « soloplan ») et repris par le chrono des séances solo.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Icon, Stat, useToast, useLoad, TIME } from '../ui.jsx'
import { STATIONS, fmt, parseT, normPlan, todayISO } from '../lib/hyrox.js'
import { plansOf } from './common.js'
import { statsAt, fillStats } from '../lib/trend.js'

const KIND = 'soloplan'
let CACHE = null
/** Mon plan solo enregistré (ou null) */
export async function loadSoloPlan() {
  if (CACHE) return CACHE
  try { const L = await api.journal.list(KIND); CACHE = L && L[0] ? { id: L[0].id, plan: normPlan(L[0].data.plan) } : { id: null, plan: null } } catch { CACHE = { id: null, plan: null } }
  return CACHE
}
export const useSoloPlan = () => useLoad(loadSoloPlan, [])
export const totalOf = o => Object.values(o).reduce((a, v) => a + (+v || 0), 0)

export default function SoloPlanPage() {
  const { profile, sessions, teams } = useApp(), toast = useToast()
  const sp = useSoloPlan()
  const [o, setO] = useState(null)
  const obj = o || (sp.data && sp.data.plan ? sp.data.plan.obj : null) || normPlan(null).obj
  const set = (k, v) => setO({ ...obj, [k]: v })
  const setAll = (pre, v, n = 8) => { const x = { ...obj }; for (let k = 1; k <= n; k++) x[pre + k] = v; setO(x) }
  // Mon niveau actuel (séances, bilan) : point de départ proposé
  const now = useMemo(() => fillStats(statsAt(profile.id, sessions, plansOf(teams), null, todayISO())), [sessions])
  function fromLevel() {
    if (!now) return toast('Pas encore assez de séances pour estimer votre niveau')
    const x = { ...obj }
    for (let k = 1; k <= 8; k++) { x['r' + k] = Math.round(now.pace); x['ri' + k] = Math.round(now.rox * 0.6); if (k < 8) x['ro' + k] = Math.round(now.rox * 0.4) }
    STATIONS.forEach(s => { x[s.id] = Math.round(now.st[s.id]) })
    setO(x); toast('Objectifs remplis d’après votre niveau actuel : ajustez-les puis enregistrez')
  }
  async function save() {
    const plan = { ...normPlan(null), obj }
    try {
      const cur = await loadSoloPlan()
      if (cur.id) await api.journal.update(cur.id, { data: { plan } }); else await api.journal.add({ kind: KIND, day: todayISO(), data: { plan } })
      CACHE = null; sp.reload(); setO(null); toast('Plan solo enregistré')
    } catch (e) { toast(e.message) }
  }
  const tot = totalOf(obj), run = [1, 2, 3, 4, 5, 6, 7, 8].reduce((a, k) => a + (+obj['r' + k] || 0), 0)
  const rox = Object.entries(obj).filter(([k]) => /^r[io]\d/.test(k)).reduce((a, [, v]) => a + (+v || 0), 0)
  const inp = { width: 74, textAlign: 'right' }
  const T = (k, label, sub) => <Row key={k + fmt(obj[k] || 0)} title={label} sub={sub} value={<input className="num" style={inp} {...TIME} defaultValue={fmt(obj[k] || 0)} onBlur={e => { const v = parseT(e.target.value); if (v > 0) set(k, v) }} aria-label={label} />} />
  const same = pre => { const L = Object.keys(obj).filter(k => new RegExp('^' + pre + '\\d$').test(k)).map(k => obj[k]); return L.every(v => v === L[0]) ? L[0] : null }
  return <Page back="#/plan/courses" title="Mon plan solo" subtitle="Objectifs de mes Hyrox en solo : repris par le chrono, la montre et l’analyse des séances solo.">
    <div className="stats" style={{ marginBottom: 4 }}>
      <Stat k="Temps visé" v={fmt(tot)} d={'courses ' + fmt(run) + ' · Rox ' + fmt(rox)} />
      <Stat k="Niveau actuel" v={now ? fmt(Math.round(8 * now.pace + STATIONS.reduce((a, s) => a + now.st[s.id], 0) + 15 * now.rox)) : '—'} d={now ? (now.rough ? 'estimation approximative' : 'd’après vos séances') : 'pas assez de séances'} />
    </div>
    <button className="btn glass block small" onClick={fromLevel}><Icon name="spark" size={16} />Partir de mon niveau actuel</button>
    <Sec title="Courses" foot="Temps pour 1 km. Modifiez une course pour un objectif différent (départ prudent, dernière course…).">
      <List>
        <Row title="Les 8 courses" sub={same('r') != null ? 'allure ' + fmt(same('r')) + '/km' : 'objectifs différents par course'} value={<input className="num" style={inp} {...TIME} key={'all' + same('r')} defaultValue={same('r') != null ? fmt(same('r')) : ''} placeholder="m:ss" onBlur={e => { const v = parseT(e.target.value); if (v > 0) setAll('r', v) }} aria-label="Temps de chaque course" />} />
        {[1, 2, 3, 4, 5, 6, 7, 8].map(k => T('r' + k, 'Course ' + k))}
      </List>
    </Sec>
    <Sec title="Rox" foot="Entrée : de la fin de la course au début de l’atelier. Sortie : de la fin de l’atelier au départ de la course.">
      <List>
        <Row title="Entrée (chaque)" value={<input className="num" style={inp} {...TIME} key={'ri' + same('ri')} defaultValue={same('ri') != null ? fmt(same('ri')) : ''} onBlur={e => { const v = parseT(e.target.value); if (v > 0) setAll('ri', v) }} aria-label="Rox entrée" />} />
        <Row title="Sortie (chaque)" value={<input className="num" style={inp} {...TIME} key={'ro' + same('ro')} defaultValue={same('ro') != null ? fmt(same('ro')) : ''} onBlur={e => { const v = parseT(e.target.value); if (v > 0) setAll('ro', v, 7) }} aria-label="Rox sortie" />} />
      </List>
    </Sec>
    <Sec title="Ateliers">
      <List>{STATIONS.map(s => T(s.id, s.label, now ? 'niveau actuel ' + fmt(Math.round(now.st[s.id])) : null))}</List>
    </Sec>
    <button className="btn block" onClick={save} disabled={!o}>Enregistrer le plan</button>
    <p className="foot">Les nouvelles séances Hyrox en solo prennent ces objectifs. Pour une séance déjà créée, ils s’appliquent si elle n’a pas d’objectifs propres.</p>
  </Page>
}
