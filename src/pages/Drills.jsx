// Fiches atelier : point faible de chaque station, exercices ciblés, séance prête à lancer, test et courbe de progression.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Chips, Seg, Empty, Icon, useLoad } from '../ui.jsx'
import { LineChart } from '../charts.jsx'
import { fmt, frDate, STATION } from '../lib/hyrox.js'
import { gapsOf } from '../lib/gaps.js'
import { isCustom, isPlanned, expand, stepLabel, fmtTarget, rpeOf, EX } from '../lib/custom.js'
import { addDays } from '../lib/plan.js'
import { usePlanData } from './Plan.jsx'
import { DRILLS, DRILL_ORDER, diagnose, priority, drillCtx, drillSession, drillResults } from '../lib/drills.js'

const ICON = { run: 'flag', ski: 'bolt', row: 'bolt', push: 'bolt', pull: 'bolt', burp: 'bolt', farm: 'bolt', lunge: 'bolt', wb: 'bolt' }
const COL = s => s >= 1.2 ? '#ff375f' : s >= 0.6 ? '#ff9f0a' : s > 0 ? '#ffd60a' : '#30d158'

/** Signaux par station : bilan, lacune calculée, perte sous fatigue (série 2 / 2e moitié), ressenti */
function useSignals() {
  const { sessions, profile } = useApp()
  const P = usePlanData()
  const lv = useLoad(() => api.journal.list('level'), [])
  const self = (((lv.data || [])[0] || {}).data || {}).self || {}
  const calc = useMemo(() => P.ready ? gapsOf(P.an.mine, { profile, e1rm: P.ins.e1rm }) : [], [P.ready, P.an.mine])
  const since = addDays(new Date().toISOString().slice(0, 10), -60)
  const mine = useMemo(() => sessions.filter(s => isCustom(s) && !isPlanned(s) && s.session_date >= since && s.athletes && (s.athletes.A === profile.id || s.athletes.B === profile.id)), [sessions])
  const sig = useMemo(() => Object.fromEntries(DRILL_ORDER.map(st => {
    // perte sous fatigue : même exercice fait 2 fois dans une séance (tours), dernière séance qui le contient
    let drop = null, rp = []
    mine.forEach(s => {
      const slot = s.athletes.A === profile.id ? 'A' : 'B'
      const L = (s.data.steps || []).filter(x => x.ex === st && (x.w === slot || x.w === 'AB') && x.s != null && x.e != null)
      L.forEach(x => { const r = rpeOf(x.done, slot); if (r != null) rp.push(r) })
      if (L.length >= 2) { const a = (L[0].e - L[0].s), b = (L[L.length - 1].e - L[L.length - 1].s); if (a > 0) drop = Math.max(drop ?? -1, b / a - 1) }
    })
    const gap = calc.find(g => (st === 'run' ? g.id === 'run' : g.st === st))
    const S = st === 'run' ? self.run : self[st]
    return [st, { self: S, gap, drop, rpe: rp.length ? rp.reduce((a, b) => a + b, 0) / rp.length : null }]
  })), [mine, calc, self])
  return { ready: P.ready && !lv.loading, sig, P, profile, sessions }
}

export function DrillsPage() {
  const { ready, sig } = useSignals()
  if (!ready) return <Page back="#/moi" title="Fiches atelier"><p className="muted">Chargement…</p></Page>
  const L = DRILL_ORDER.map(st => { const D = diagnose(st, sig[st]); return { st, D, p: priority(D) } }).sort((a, b) => b.p - a.p)
  return <Page back="#/moi" title="Fiches atelier" subtitle="Pour chaque station : ce qui vous limite, des exercices vraiment ciblés, un test pour mesurer.">
    <Sec title="Par priorité" foot="Priorité calculée d’après votre bilan « Mon niveau », vos temps par rapport aux repères, la perte sous fatigue (2e tour) et votre ressenti. Mettez à jour « Mon niveau » pour affiner.">
      <List>{L.map(({ st, D, p }) => <Row key={st} icon={st === 'run' ? 'flag' : 'bolt'} color={COL(p)} title={DRILLS[st].label}
        sub={p > 0 ? 'À travailler : ' + D.filter(f => f.score > 0).slice(0, 2).map(f => f.label.toLowerCase()).join(', ') + ' · ' + D[0].why[0] : 'Pas de point faible repéré : maintien, ou choisissez un axe'}
        value={p >= 1.2 ? 'haute' : p >= 0.6 ? 'moyenne' : p > 0 ? 'faible' : ''} href={'#/progres/ateliers/' + st} />)}</List>
    </Sec>
  </Page>
}

export function DrillPage({ st }) {
  const { ready, sig, P, profile, sessions } = useSignals()
  const D = DRILLS[st]
  const diag = useMemo(() => ready && D ? diagnose(st, sig[st]) : [], [ready, sig])
  const [pick, setPick] = useState(null)
  if (!D) return <Page back="#/progres/ateliers" title="Fiche atelier"><Empty>Atelier inconnu.</Empty></Page>
  if (!ready) return <Page back="#/progres/ateliers" title={D.label}><p className="muted">Chargement…</p></Page>
  const auto = diag.filter(f => f.score > 0).slice(0, diag[1] && diag[1].score >= diag[0].score * 0.7 ? 2 : 1).map(f => f.id)
  const sel = pick || (auto.length ? auto : [D.factors[0].id])
  const ctx = drillCtx(st, { profile, e1rm: P.ins.e1rm, pace: P.an.pace })
  const ses = drillSession(st, sel, ctx)
  const steps = expand(ses.blocks)
  const min = Math.round(steps.reduce((a, x) => a + (x.target.time || (x.target.meters ? x.target.meters * ({ run: 0.33, ski: 0.25, row: 0.25, bike: 0.12, farm: 0.6, burp: 2.5, push: 3, pull: 4, lunge: 2.5, sledrow: 3 }[x.ex] || 1) : (x.target.reps || 10) * 3)) + (x.rest || 0), 0) / 60)
  const res = drillResults(sessions, profile.id, st)
  const test = D.test(ctx)
  const go = (blocks, title, extra) => { try { localStorage.setItem('hx-prefill', JSON.stringify({ blocks, title, extra })) } catch {} location.hash = '#/seance/specifique?back=' + encodeURIComponent('#/progres/ateliers/' + st) }
  const toggle = id => { const cur = sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]; setPick(cur.length ? cur : [id]) }
  const s0 = sig[st] || {}
  return <Page back="#/progres/ateliers" title={D.label} subtitle={'Format de course : ' + D.unit + (ctx.L ? ' · charge ' + ctx.L + ' kg' + (st === 'farm' ? ' par main' : '') : '')}>
    <Sec title="Ce qui vous limite">
      <div className="glass card">
        {diag.filter(f => f.score > 0).length ? diag.filter(f => f.score > 0).map(f => <div key={f.id} className="tip"><span className="dot" style={{ background: COL(f.score) }} /><span className="small"><b>{f.label}</b> : {f.why.join(' ; ')}</span></div>)
          : <p className="small muted" style={{ margin: 0 }}>Rien de saillant dans vos données. Indiquez votre ressenti sur cet atelier dans « Mon niveau » ou choisissez un axe ci-dessous.</p>}
        {s0.drop != null && s0.drop < 0.08 && <div className="tiny muted" style={{ marginTop: 4 }}>Sous fatigue, vous tenez bien ({s0.drop >= 0 ? '+' : ''}{Math.round(s0.drop * 100)} % au 2e tour).</div>}
        <a className="btn plain small" style={{ padding: '4px 0', marginTop: 4 }} href="#/progres/niveau">Mettre à jour mon ressenti (Mon niveau)</a>
      </div>
    </Sec>
    <Sec title="Axe à travailler">
      <Chips value={null} onChange={toggle} label="Axes" options={D.factors.map(f => [f.id, (sel.includes(f.id) ? '✓ ' : '') + f.label])} />
      {D.factors.filter(f => sel.includes(f.id)).map(f => <div key={f.id} className="glass card" style={{ marginTop: 8 }}>
        <b>{f.label}</b><div className="small muted" style={{ marginTop: 2 }}>Signes : {f.signs}</div>
        <div style={{ marginTop: 6 }}>{f.cues.map((c, i) => <div key={i} className="tip"><span className="dot good" /><span className="small">{c}</span></div>)}</div>
      </div>)}
    </Sec>
    <Sec title={'Séance ciblée · ≈ ' + min + ' min'} foot="Charges proposées d’après la charge de course et vos 1RM estimés : ajustez-les avant de lancer. À faire 1 à 2 fois par semaine, par exemple dans un créneau renfo du programme.">
      <List>{ses.blocks.map((b, i) => {
        const items = b.type === 'group' ? b.items : [b]
        const head = b.type === 'group' ? ({ emom: `EMOM ${b.minutes} min`, interval: `${b.rounds} × ${b.work} s effort / ${b.rest} s récup`, circuit: `Circuit ${b.rounds} tours`, tabata: 'Tabata', superset: `Superset ${b.rounds} tours` }[b.fmt] || 'Bloc') : null
        return <div className="row stack" key={i}>
          {head && <span className="badge accent" style={{ alignSelf: 'flex-start' }}>{head}</span>}
          {items.map((x, k) => <div key={k}><b>{x.name || (EX[x.ex] || {}).label || x.ex}</b> <span className="small">{b.type === 'group' ? fmtTarget(x.target) : `${b.setTargets ? b.setTargets.map(t => t.reps).join('-') + ' reps · ' + fmtTarget({ ...b.target, reps: null }) : (b.sets > 1 ? b.sets + ' × ' : '') + fmtTarget(b.target)}${b.tempo ? ' · tempo ' + b.tempo : ''}${b.rest ? ' · récup ' + fmt(b.rest) : ''}`}</span>
            {x.note && <div className="small muted">{x.note}</div>}</div>)}
        </div> })}</List>
      <button className="btn block" style={{ marginTop: 10 }} onClick={() => go(ses.blocks, ses.title, { drill: ses.drill })}><Icon name="play" size={18} />Préparer cette séance</button>
      <p className="tiny muted center" style={{ marginTop: 4 }}>Elle s’ouvre dans l’éditeur : lancez-la tout de suite ou choisissez une date.</p>
    </Sec>
    <Sec title="Test et progression" foot={`Refaites le test toutes les 3 à 4 semaines, à la même charge. La courbe reprend aussi vos ${D.unit} complets faits en séance perso. Seul et en duo sont séparés : en duo, c’est le temps de l’atelier à deux.`}>
      <DrillProgress res={res} unit={D.unit} />
      <button className="btn glass block" style={{ marginTop: 10 }} onClick={() => go(test.blocks, test.title, { drillTest: st })}><Icon name="timer" size={18} />{test.title}</button>
    </Sec>
  </Page>
}

/** Résultats du test : une courbe par contexte (seul ou en duo), un point par séance (meilleur temps du jour), puis la liste détaillée */
function DrillProgress({ res, unit }) {
  const cats = [['solo', 'Seul'], ['duo', 'En duo']].map(([k, l]) => [k, l, res.filter(r => (k === 'duo') === r.duo)]).filter(c => c[2].length)
  const [cat, setCat] = useState(null)
  if (!res.length) return <div className="glass card small muted">Pas encore de résultat sur {unit}. Faites le test une première fois : c’est votre point de départ.</div>
  const cur = cats.find(c => c[0] === cat) || cats.reduce((p, q) => q[2].length > p[2].length ? q : p)
  const R = cur[2]
  const days = Object.values(R.reduce((m, r) => { if (!m[r.date] || r.t < m[r.date].t) m[r.date] = r; return m }, {})).sort((x, y) => x.date.localeCompare(y.date))
  const best = Math.min(...R.map(r => r.t)), first = days[0], last = days[days.length - 1], col = cur[0] === 'duo' ? '#ff9f0a' : '#0a84ff'
  return <>
    {cats.length > 1 && <Seg value={cur[0]} onChange={setCat} options={cats.map(c => [c[0], c[1] + ' (' + c[2].length + ')'])} />}
    <div className="glass card">
      <div className="row-gap small"><b>{cur[0] === 'duo' ? 'Temps de l’atelier à deux' : 'Votre temps'} sur {unit}</b><span className="spacer" /><span className="muted">meilleur <b className="num">{fmt(best)}</b></span></div>
      {days.length > 1 ? <>
        <LineChart height={140} invert yFmt={v => fmt(v)} xFmt={v => { const x = days[Math.round(v)]; return x ? frDate(x.date).slice(0, 5) : '' }}
          series={[{ color: col, dots: true, width: 2.5, pts: days.map((r, i) => [i, r.t]) }]} />
        <div className="small" style={{ marginTop: 4 }}>Un point par séance (meilleur temps du jour), plus haut = plus rapide. Depuis le {frDate(first.date)} : <b className={last.t < first.t ? 'good' : last.t > first.t ? 'bad' : ''}>{last.t < first.t ? '−' + fmt(first.t - last.t) + ', en progrès' : last.t > first.t ? '+' + fmt(last.t - first.t) + ', à surveiller' : 'stable'}</b>.</div>
      </> : <div className="small muted" style={{ marginTop: 4 }}>Une seule séance pour l’instant : la courbe apparaît à la deuxième.</div>}
    </div>
    <div className="glass card scroll-x"><table className="tbl"><thead><tr><th>Date</th><th>Séance</th><th className="r">Temps</th>{cur[0] === 'duo' && <th className="r">Ma part</th>}<th className="r">vs meilleur</th></tr></thead><tbody>
      {[...R].reverse().slice(0, 10).map((r, k) => <tr key={k} onClick={() => { location.hash = '#/seance/' + r.id + '/stats' }} style={{ cursor: 'pointer' }}>
        <td className="num">{frDate(r.date).slice(0, 5)}</td><td>{r.test ? 'Test' : r.name}{r.tour ? ' · tour ' + r.tour : ''}</td>
        <td className="r num"><b>{fmt(r.t)}</b></td>{cur[0] === 'duo' && <td className="r num">{r.mine != null ? fmt(r.mine) : '—'}</td>}
        <td className={'r num ' + (r.t === best ? 'good' : '')}>{r.t === best ? 'meilleur' : '+' + fmt(r.t - best)}</td></tr>)}
    </tbody></table></div>
  </>
}
