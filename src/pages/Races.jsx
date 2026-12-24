import React, { useEffect, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Field, Seg, Sheet, Empty, Icon, useToast, maskT, Chips, Stat, useLoad } from '../ui.jsx'
import { RaceTeamTrend } from './Teams.jsx'
import { LevelTrend } from './Level.jsx'
import { fmt, parseT, frDate, daysUntil, todayISO } from '../lib/hyrox.js'
import { RACE_TYPE, activeTeams, mainRace, upcoming, PRIORITY, teamName, kindOf, isDuo } from './common.js'
import { SPORTS, VARIANTS, formatInfo, isHyroxLike, defaultBlocks } from '../lib/formats.js'
import { FormatEditor } from './Custom.jsx'

export default function Races() {
  const { races, profile, teams } = useApp()
  const [edit, setEdit] = useState(null)
  const [filter, setFilter] = useState('all')
  useEffect(() => { try { const pf = JSON.parse(localStorage.getItem('hx-race-prefill') || 'null'); if (pf) { localStorage.removeItem('hx-race-prefill'); setEdit({ ...blank, ...pf }) } } catch {} }, [])
  const shown = races.filter(r => filter === 'all' || (filter === 'solo' ? r.format === 'solo' : r.team_id === filter))
  const up = shown.filter(r => r.race_date >= todayISO()), past = shown.filter(r => r.race_date < todayISO()).reverse()
  const main = mainRace(races)
  const blank = { sport: 'hyrox', variant: null, km: null, dplus: null, name: '', city: '', race_date: '', format: 'solo', division: 'open', category: profile.sex === 'F' ? 'femme' : 'homme', team_id: null, goal_seconds: null, result_seconds: null, notes: '', priority: upcoming(races).length ? 'B' : 'A' }
  const item = r => <Row key={r.id} icon="flag" color={r.priority === 'A' ? '#ff375f' : !isHyroxLike(r) ? '#a34d00' : r.format === 'duo' ? '#ff9f0a' : '#0a84ff'} title={<>{r.name}{main && r.id === main.id && <span className="badge accent" style={{ marginLeft: 6 }}>programme</span>}</>} href={'#/course/' + r.id}
    sub={`${frDate(r.race_date)}${r.city ? ' · ' + r.city : ''} · ${RACE_TYPE(r)}${r.team_id ? ' · ' + (teamName(teams, r.team_id) || 'duo') : ''} · ${PRIORITY[r.priority || 'B']}`}
    value={r.result_seconds ? fmt(r.result_seconds) : r.race_date >= todayISO() ? 'J−' + daysUntil(r.race_date) : r.goal_seconds ? fmt(r.goal_seconds) : ''} />
  return <Page title="Courses" actions={<button className="icon-btn glass" onClick={() => setEdit(blank)} aria-label="Ajouter une course"><Icon name="plus" /></button>}>
    {teams.length > 0 && <Chips value={filter} onChange={setFilter} label="Filtrer" options={[['all', 'Toutes'], ...teams.map(t => [t.id, t.name]), ['solo', 'Solo']]} />}
    <YearBlocks races={upcoming(races)} />
    <List><Row icon="flag" color="#ff9f0a" title="Mon plan de course solo" sub="Objectifs par course, Rox et atelier pour mes Hyrox en solo" href="#/plan/solo" chev /></List>
    <Sec title="À venir" foot="Hyrox, course à pied, trail, Spartan (dont Hurricane Heat)… La plus proche alimente le compte à rebours ; l’objectif principal (A) pilote le programme, et après chaque course le plan enchaîne sur la suivante.">
      {up.length ? <List>{up.map(item)}</List> : <div className="glass card"><Empty icon="flag">Aucune course prévue.<br /><button className="btn small" style={{ marginTop: 12 }} onClick={() => setEdit(blank)}>Ajouter une course</button></Empty></div>}
    </Sec>
    {past.length > 0 && <Sec title="Passées"><List>{past.map(item)}</List></Sec>}
    {edit && <RaceSheet race={edit} onClose={() => setEdit(null)} />}
  </Page>
}

/** Frise des prochaines courses : un bloc de préparation par course, enchaînés (le plan suit l'objectif en cours) */
function YearBlocks({ races }) {
  const L = races.slice(0, 5)
  if (L.length < 2) return null
  const t0 = Date.now(), span = Math.max(1, Date.parse(L[L.length - 1].race_date) - t0)
  const COL = ['#0a84ff', '#a34d00', '#7a1f1f', '#5e5ce6', '#1f9d4d']
  let prev = t0
  return <div className="glass card">
    <b>Mon année en blocs</b>
    <div style={{ display: 'flex', height: 28, borderRadius: 10, overflow: 'hidden', margin: '8px 0 4px' }}>{L.map((r, i) => { const t = Date.parse(r.race_date), w = Math.max(6, (t - prev) / span * 100); prev = t
      return <span key={r.id} title={r.name} style={{ width: w + '%', background: COL[i % COL.length], color: '#fff', fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', padding: '0 4px' }}>{r.name}</span> })}</div>
    <div className="tiny muted">{L.map(r => frDate(r.race_date) + ' ' + r.name).join(' → ')}</div>
    <div className="tiny muted" style={{ marginTop: 4 }}>Après chaque course, le programme propose d’enchaîner sur la suivante (récupération puis nouveau bloc).</div>
  </div>
}

/** Fiche d'une course : comme l'écran d'une équipe, avec ses données, la courbe, et les liens vers l'équipe et le programme */
export function RaceDetail({ id }) {
  const { races, teams, profile, user } = useApp()
  const [edit, setEdit] = useState(false)
  const r = races.find(x => x.id === id)
  const lv = useLoad(() => api.journal.list('level'), [])
  if (!r) return <Page back="#/plan/courses" title="Course"><Empty icon="flag">Course introuvable.</Empty></Page>
  const team = r.team_id ? teams.find(t => t.id === r.team_id) : null
  const main = mainRace(races), isMain = main && main.id === r.id, future = r.race_date >= todayISO()
  const d = r.result_seconds && r.goal_seconds ? r.result_seconds - r.goal_seconds : null
  return <Page back="#/plan/courses" title={r.name} subtitle={`${frDate(r.race_date)}${r.city ? ' · ' + r.city : ''} · ${RACE_TYPE(r)}`}
    actions={<button className="btn small glass" onClick={() => setEdit(true)}>Modifier</button>}>
    <div className="stats">
      <Stat k={future ? 'Jour J' : 'Date'} v={future ? 'J−' + daysUntil(r.race_date) : frDate(r.race_date)} d={PRIORITY[r.priority || 'B']} />
      <Stat k="Objectif" v={r.goal_seconds ? fmt(r.goal_seconds) : '—'} d={r.goal_seconds ? '' : 'à définir'} />
      {!future && <Stat k="Résultat" v={r.result_seconds ? fmt(r.result_seconds) : '—'} d={d != null ? (d <= 0 ? fmt(-d) + ' sous l’objectif' : fmt(d) + ' au-dessus') : ''} tone={d != null ? (d <= 0 ? 'good' : 'bad') : ''} />}
      {isHyroxLike(r) ? <Stat k="Format" v={r.format === 'duo' ? 'Duo' : r.format === 'relais' ? 'Relais' : 'Solo'} d={(r.division === 'pro' ? 'Pro' : 'Open') + (r.category ? ' · ' + r.category : '')} /> : <Stat k="Format" v={RACE_TYPE(r)} d={r.km ? r.km + ' km' + (r.dplus ? ' · ' + r.dplus + ' m D+' : '') : ''} />}
    </div>
    <List>
      {team && <Row icon="team" color="#ff9f0a" title={team.name} sub="Voir l’équipe : coéquipiers, plan de course, séances" href={'#/equipe/' + team.id} />}
      {team && isDuo(team) && <Row icon="cal" color="#ff9f0a" title="Plan de course du duo" sub="Répartition des relais et objectifs par atelier" href={'#/equipe/' + team.id + '/plan'} />}
      {r.format === 'duo' && !team && <Row icon="team" color="#8e8e93" title="Associer une équipe" sub="Pour suivre la courbe du duo" onClick={() => setEdit(true)} />}
      {(future || daysUntil(r.race_date) >= -3) && <Row icon="flag" color="#ff375f" title="Jour de course" sub={future ? 'Horaires, échauffement, plan de passage, nutrition' + (/^hh/.test(r.variant || '') ? ', sac de mission' : '') : 'Bilan de la course'} href={'#/course/' + r.id + '/jour'} />}
      {isMain && <Row icon="cal" color="#5e5ce6" title="Programme jusqu’à cette course" sub="Objectif principal : pilote l’entraînement" href="#/plan" />}
      <Row icon="flag" color="#ff375f" title="Modifier la course" sub="Date, objectif, résultat, priorité, notes" onClick={() => setEdit(true)} />
    </List>
    {!isHyroxLike(r) && (() => { const F = formatInfo(r); return <>
      <div className="card" style={{ background: '#11151c', color: '#fff', borderRadius: 22 }}><div className="tiny" style={{ color: '#ffb340', fontWeight: 700, letterSpacing: '.06em' }}>{F.title.toUpperCase()}</div><div className="small" style={{ color: '#d6dbe4', marginTop: 4 }}>{F.summary}</div></div>
      {F.events.length > 0 && <><h2 className="sec">Ce qui t’attend et comment t’y préparer</h2><List>{F.events.map(([a, b]) => <div className="row" key={a}><span className="label"><span className="t">{a}</span><span className="s">{b}</span></span></div>)}</List></>}
      {F.tip && <p className="foot">{F.tip}{isMain ? ' Le programme est construit pour ce format.' : ' Passez cette course en objectif A pour que le programme s’y prépare.'}</p>}
    </> })()}
    {r.notes && <><h2 className="sec">Notes</h2><div className="glass card"><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.notes}</p></div></>}
    {future && team && isDuo(team) && <RaceTeamTrend t={team} />}
    {future && !team && r.format === 'solo' && isMain && !lv.loading && <LevelTrend level={(lv.data || [])[0] || null} />}
    {edit && <RaceSheet race={r} onClose={() => setEdit(false)} />}
  </Page>
}

function RaceSheet({ race, onClose }) {
  const { teams, profile, user, reload } = useApp(), toast = useToast()
  const [f, setF] = useState({ ...race, goal: race.goal_seconds ? fmt(race.goal_seconds) : '', result: race.result_seconds ? fmt(race.result_seconds) : '' })
  const [err, setErr] = useState(''), [fmtOpen, setFmtOpen] = useState(false)
  const mine = activeTeams(teams, profile.id)
  const set = k => e => setF({ ...f, [k]: e.target ? e.target.value : e })
  const owner = !race.id || race.user_id === user.id
  async function save() {
    const g = parseT(f.goal), r = parseT(f.result)
    if (!f.name || !f.race_date) return setErr('Nom et date obligatoires')
    if (Number.isNaN(g) || Number.isNaN(r)) return setErr('Temps au format h:mm:ss')
    const hy = isHyroxLike(f)
    const row = { sport: f.sport || 'hyrox', variant: f.variant || null, km: f.km ? +String(f.km).replace(',', '.') || null : null, dplus: f.dplus ? parseInt(f.dplus) || null : null, priority: f.priority || 'B', name: f.name, city: f.city, race_date: f.race_date, format: hy ? f.format : 'solo', division: f.division, category: f.category, team_id: hy && f.format === 'solo' ? null : (f.team_id || null), goal_seconds: g, result_seconds: r, notes: f.notes || '' }
    if (race.id) row.id = race.id; else row.user_id = user.id
    if (!hy || (f.blocks && f.blocks.length)) row.blocks = f.blocks && f.blocks.length ? f.blocks : null
    try { await api.races.save(row); await reload(['races']); toast('Course enregistrée'); onClose() }
    catch (e) {
      // Base pas encore mise à jour (script v2-2-courses.sql) : on enregistre sans le format détaillé
      if (/blocks/.test(e.message) && row.blocks !== undefined) { delete row.blocks; try { await api.races.save(row); await reload(['races']); toast('Course enregistrée (format détaillé : mise à jour du serveur nécessaire)'); onClose() } catch (e2) { setErr(e2.message) } }
      else setErr(e.message)
    }
  }
  async function del() { if (!confirm('Supprimer cette course ?')) return; await api.races.remove(race.id); await reload(['races']); onClose(); if (location.hash.startsWith('#/course/')) location.hash = '#/plan/courses' }
  return <Sheet title={race.id ? 'Course' : 'Nouvelle course'} onClose={onClose} actions={<button className="btn plain" onClick={save}>OK</button>}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 10 }}>{SPORTS.map(x => <button key={x.id} className={'btn small ' + ((f.sport || 'hyrox') === x.id ? '' : 'glass')} style={{ flexDirection: 'column', alignItems: 'flex-start', minHeight: 54, padding: '6px 10px', gap: 0 }} aria-pressed={(f.sport || 'hyrox') === x.id}
      onClick={() => setF({ ...f, sport: x.id, variant: (VARIANTS[x.id] || [])[0] ? (f.sport === x.id ? f.variant : VARIANTS[x.id][0].id) : null })}><b style={{ fontSize: 13 }}>{x.label}</b><span className="tiny" style={{ opacity: .75 }}>{x.sub}</span></button>)}</div>
    {VARIANTS[f.sport] && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 10 }}>{VARIANTS[f.sport].map(v => <button key={v.id} className={'btn small ' + (f.variant === v.id ? '' : 'glass')} style={{ flexDirection: 'column', minHeight: 46, padding: '4px 6px', gap: 0 }} aria-pressed={f.variant === v.id} onClick={() => setF({ ...f, variant: v.id })}><b style={{ fontSize: 13 }}>{v.label}</b>{v.sub && <span className="tiny" style={{ opacity: .75 }}>{v.sub}</span>}</button>)}</div>}
    {isHyroxLike(f) && <Seg value={f.format} onChange={v => setF({ ...f, format: v, team_id: null })} options={[['solo', 'Solo'], ['duo', 'Duo'], ['relais', 'Relais']]} />}
    {isHyroxLike(f) && <Seg value={f.division} onChange={set('division')} options={[['open', 'Open'], ['pro', 'Pro']]} />}
    <Seg value={f.priority || 'B'} onChange={set('priority')} options={[['A', 'Objectif A'], ['B', 'Importante B'], ['C', 'Préparation C']]} />
    <List>
      <Field label="Nom"><input value={f.name} onChange={set('name')} placeholder="Hyrox Paris" /></Field>
      <Field label="Ville"><input value={f.city || ''} onChange={set('city')} placeholder="Paris" /></Field>
      <Field label="Date"><input type="date" value={f.race_date} onChange={set('race_date')} /></Field>
      {(f.sport === 'trail' || f.sport === 'libre' || (f.sport === 'ocr' && f.variant === 'autre')) && <Field label="Distance" sub="km"><input inputMode="decimal" value={f.km || ''} onChange={set('km')} placeholder="25" /></Field>}
      {(f.sport === 'trail' || f.sport === 'ocr') && <Field label="Dénivelé +" sub="m"><input inputMode="numeric" value={f.dplus || ''} onChange={set('dplus')} placeholder="—" /></Field>}
      <Field label="Catégorie"><select value={f.category || ''} onChange={set('category')}><option value="homme">Homme</option><option value="femme">Femme</option><option value="mixte">Mixte</option></select></Field>
      {(() => { // Équipe : duo pour un Hyrox duo, relais pour un Hyrox relais, groupe (facultatif) pour les autres courses
        const hy = isHyroxLike(f); if (hy && f.format === 'solo') return null
        const want = hy ? (f.format === 'relais' ? 'relais' : 'duo') : 'groupe', L = mine.filter(t => kindOf(t) === want)
        return <Field label={hy ? 'Équipe' : 'Avec mon groupe'} sub={L.length ? (hy ? '' : 'Facultatif : la course apparaît chez chaque membre') : 'Créez d’abord ' + (want === 'groupe' ? 'un groupe' : want === 'relais' ? 'un relais' : 'un duo') + ' dans Social'}><select value={f.team_id || ''} onChange={set('team_id')}><option value="">—</option>{L.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      })()}
      <Field label="Objectif" sub="h:mm:ss"><input inputMode="numeric" value={f.goal} onChange={e => setF({ ...f, goal: maskT(e.target.value) })} placeholder={/^hh/.test(f.variant || '') ? 'finir' : '1:25:00'} /></Field>
      <Field label="Résultat" sub="Après la course"><input inputMode="numeric" value={f.result} onChange={e => setF({ ...f, result: maskT(e.target.value) })} placeholder="—" /></Field>
      <div className="row stack"><span className="small muted">Notes</span><textarea value={f.notes || ''} onChange={set('notes')} placeholder="Vague de départ, hôtel…" /></div>
    </List>
    {!isHyroxLike(f) && (f.sport === 'libre' || (f.blocks && f.blocks.length) || fmtOpen ? <>
      <h2 className="sec">Format de la course</h2>
      <p className="small muted" style={{ margin: '0 4px 6px' }}>Les épreuves dans l’ordre, comme une séance : distances, répétitions, charges. Le jour J, le chrono suit ce format.</p>
      <FormatEditor blocks={f.blocks || []} onChange={b => setF({ ...f, blocks: b })} />
    </> : <button className="btn glass block small" style={{ marginTop: 10 }} onClick={() => { setFmtOpen(true); if (!(f.blocks && f.blocks.length)) setF({ ...f, blocks: defaultBlocks(f) }) }}>Compléter le format (épreuves)</button>)}
    {err && <p className="err">{err}</p>}
    <button className="btn block" style={{ marginTop: 14 }} onClick={save}>Enregistrer</button>
    {race.id && owner && <button className="btn plain block" style={{ marginTop: 6, color: 'var(--bad)' }} onClick={del}>Supprimer</button>}
  </Sheet>
}
