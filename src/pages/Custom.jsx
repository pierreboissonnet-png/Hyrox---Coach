// Séances spécialisées : création (modèles), chrono par blocs, saisie du réalisé, analyses.
import { deleteSession } from '../lib/activity.js'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../App.jsx'
import { hasB } from '../lib/session.js'
import { api } from '../lib/api.js'
import { RelayBeeper, BeepToggle, BeepTest, beepsOn, VoiceCoach, VoiceToggle } from './Beeps.jsx'
import { unlockAudio } from '../lib/beep.js'
import { techOf, videoUrl, TECH } from '../lib/technique.js'
const TECH_LIST = () => TECH
import { Page, List, Row, Field, Seg, Empty, Icon, Stat, Sheet, useToast, useLoad, parseNum, TIME, maskT, go, Chips } from '../ui.jsx'
import { createPortal } from 'react-dom'
import { LineChart, Bars, COLORS } from '../charts.jsx'
import { fmt, fd, parseT, frDate, todayISO, tone, STATION, normPlan, planRelays, relayObjective } from '../lib/hyrox.js'
import { EXERCISES, EX, CATS, METRICS, STRENGTH, FORMATS, newBlock, newGroup, isGroup, expand, defaultTarget, emptyCustom, doneOf, achievement, paceOf, e1rm, customSummary, customEnd, progression, kcalFromHR, kcalFromMET, fmtTarget, exLabel, stepLabel, relayUnit, stepTotal, genRelays, timeRelays, rpeOf, withRpe, shareOf } from '../lib/custom.js'
import { LIBRARY, LIB_CATS, LIB } from '../lib/library.js'
import { activeZones, hits, altFor, adaptBlocks, ZONE } from '../lib/pain.js'
import { StretchSuggest } from './Body.jsx'
import { series, hrStat, zonesOf, zoneOf, hrAt } from '../lib/hr.js'
import { activeTeams, KIND, isDuo } from './common.js'
import { slotsOf, slotName } from './Teams.jsx'
import { KeeperPicker } from './Sessions.jsx'
import { HRZoom } from './HRZoom.jsx'
import { EffortCard } from './Effort.jsx'
import { customView } from '../lib/live.js'
import { useWatchLink, LiveHR } from './Live.jsx'
import { saveGameCfg, loadGameCfg, movesFromText } from '../lib/games.js'

const inp = { background: 'var(--fill)', borderRadius: 10, padding: '8px 10px', border: '1px solid rgba(120,120,128,.35)', minWidth: 0, width: '100%', textAlign: 'left', fontSize: 16, color: 'var(--ink)', boxSizing: 'border-box' }
const pct = a => a == null ? '—' : Math.round(a * 100) + ' %'

// ---------------------------------------------------------------- création
const fmtVal = (k, v) => v == null || v === '' ? '' : k === 'time' ? fmt(v) : String(v).replace('.', ',')
const readVal = (k, v) => { v = String(v || '').trim(); if (v === '') return null; if (k === 'time') { const n = parseT(v); return Number.isNaN(n) ? undefined : n } const n = parseNum(v); return n == null ? undefined : n }
/** Champs d'objectif : seulement ceux utiles à l'exercice (+ « autre mesure » au besoin) */
function TargetFields({ ex, target, onChange, hide = [], strength }) {
  const e = EX[ex] || {}
  const base = (e.m || ['time', 'reps']).filter(k => k !== 'rounds')
  const [extra, setExtra] = useState(() => Object.keys(target || {}).filter(k => target[k] != null && !base.includes(k) && METRICS[k]))
  const keys = [...new Set([...base, ...extra])].filter(k => !hide.includes(k))
  const others = ['time', 'meters', 'reps', 'load', 'cal', 'res'].filter(k => !keys.includes(k) && !hide.includes(k))
  const cols = keys.length + (strength ? 1 : 0)
  const [help, setHelp] = useState(false)
  return <div>
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, cols)}, 1fr)`, gap: 6 }}>
      {keys.map(k => <label key={k} className="small muted" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {METRICS[k][0]}{e.uni && (k === 'reps' || k === 'time') ? ' / côté' : ''} <span className="faint">({METRICS[k][1]})</span>
        <input style={inp} {...(k === 'time' ? TIME : { inputMode: 'decimal', placeholder: '—' })} defaultValue={fmtVal(k, target[k])}
          onBlur={ev => { const n = readVal(k, ev.target.value); if (n !== undefined) onChange({ ...target, [k]: n }) }} />
      </label>)}
      {strength && <label className="small muted" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span>Reps en réserve <button type="button" className="link" aria-label="Qu’est-ce que les reps en réserve ?" onClick={ev => { ev.preventDefault(); setHelp(h => !h) }} style={{ background: 'none', border: 0, padding: 0, color: 'var(--accent)', fontSize: 13 }}>ⓘ</button></span>
        <input style={inp} inputMode="numeric" placeholder="ex. 2" defaultValue={target.rir ?? ''} onBlur={ev => { const n = readVal('rir', ev.target.value); if (n !== undefined) onChange({ ...target, rir: n }) }} /></label>}
    </div>
    {help && <div className="note small" style={{ margin: '6px 0 0' }}><b>Reps en réserve (RIR)</b> : combien de répétitions vous auriez encore pu faire en fin de série. 8 reps avec 2 en réserve = une charge avec laquelle vous pourriez en faire 10. <b>0</b> = jusqu’à l’échec · <b>1–2</b> = dur mais propre, idéal pour progresser · <b>3–4</b> = confortable (semaine chargée, technique). Pour l’Hyrox, visez 1 à 3. Facultatif.</div>}
    {others.length > 0 && <div className="row-gap tiny" style={{ marginTop: 4, gap: 4 }}><span className="faint">+ mesure :</span>{others.map(k => <button key={k} className="link" style={{ fontSize: 14, padding: '2px 6px', minHeight: 0, background: 'none', border: 0, color: 'var(--accent)' }} onClick={() => setExtra(x => [...x, k])}>{METRICS[k][0].toLowerCase()}</button>)}</div>}
  </div>
}
const norm = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// Autres noms courants, pour la recherche
const ALIAS = { run: 'footing running jogging', bike: 'velo cyclisme home trainer', airbike: 'assault echo bike', row: 'rowing aviron rameur', ski: 'ski erg', wb: 'wallball wall ball medecine', burp: 'burpee saut', farm: 'farmer kettlebell marche', lunge: 'fente sac', squat: 'back squat flexion', deadlift: 'sdt deadlift', rdl: 'roumain rdl', bench: 'bench pecs', ohp: 'press militaire epaules', bentrow: 'tirage barre dos', hipthrust: 'pont fessier fessiers glute', pushup: 'pompe push up', pullup: 'traction pull up', plank: 'planche abdos', sideplank: 'planche laterale', legpress: 'presse', latpull: 'tirage poitrine lat pulldown', seatedrow: 'tirage assis poulie', legcurl: 'ischios', legext: 'quadriceps', calf: 'mollets', goblet: 'squat haltere', dbpress: 'developpe halteres pecs', curl: 'biceps', triceps: 'triceps', lateral: 'epaules deltoides', kbswing: 'kettlebell', airsquat: 'squat sans charge', mountain: 'abdos', abwheel: 'abdos', legraise: 'abdos', hollow: 'abdos gainage', russian: 'abdos obliques', mobility: 'etirements souplesse', foam: 'massage', rope: 'corde', swim: 'piscine nage', stairs: 'escaliers', walk: 'marche' }
function ExSelect({ value, name, onChange, style }) {
  const [open, setOpen] = useState(false)
  const label = value === 'free' && name ? name : (EX[value] || {}).label || 'Choisir'
  return <>
    <button type="button" onClick={() => setOpen(true)} style={{ ...inp, flex: 1, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink)', fontSize: 16, ...style }} aria-label={'Exercice : ' + label + '. Changer'}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span><Icon name="chev" size={14} style={{ transform: 'rotate(90deg)', opacity: .5 }} /></button>
    {open && createPortal(<ExSheet value={value} onClose={() => setOpen(false)} onPick={(ex, nm) => { setOpen(false); onChange(ex, nm) }} />, document.body)}
  </>
}
function ExSheet({ value, onPick, onClose }) {
  const [q, setQ] = useState(''), [openCat, setOpenCat] = useState(() => (EX[value] || {}).cat || null)
  const terms = norm(q).split(/\s+/).filter(Boolean)
  const match = e => !terms.length || terms.every(t => norm(e.label + ' ' + (ALIAS[e.id] || '') + ' ' + ((CATS.find(c => c[0] === e.cat) || [])[1] || '')).includes(t))
  const L = EXERCISES.filter(e => e.cat !== 'fmt' && e.cat !== 'sport' && match(e))
  return <Sheet title="Choisir un exercice" onClose={onClose} noBug>
    <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher : pompes, squat, rameur…" aria-label="Rechercher un exercice"
      style={{ width: '100%', boxSizing: 'border-box', fontSize: 17, padding: '10px 12px', borderRadius: 12, border: 0, background: 'var(--fill)', color: 'var(--ink)', marginBottom: 10 }} />
    {terms.length ? <p className="small muted" style={{ margin: '0 4px 6px' }}>{L.length} résultat(s)</p> : <p className="small muted" style={{ margin: '0 4px 6px' }}>Touchez une catégorie pour l’ouvrir, ou tapez un nom.</p>}
    <List>{CATS.filter(([c]) => c !== 'sport').map(([c, l]) => { const E = L.filter(e => e.cat === c); if (!E.length) return null; const op = terms.length > 0 || openCat === c
      return <React.Fragment key={c}>
        <button className="row" onClick={() => setOpenCat(op && !terms.length ? null : c)} style={{ width: '100%', background: op ? 'var(--accent-soft)' : 'transparent' }} aria-expanded={op}>
          <span className="label"><span className="t" style={{ fontWeight: 650 }}>{l}</span></span><span className="val small muted">{E.length}</span>
          <Icon name="chev" size={14} style={{ transform: op ? 'rotate(90deg)' : 'none', opacity: .5, transition: 'transform .15s' }} /></button>
        {op && E.map(e => <Row key={e.id} title={e.label} sub={e.uni ? 'unilatéral (par côté)' : null} value={e.id === value ? '✓' : ''} chev={false} onClick={() => onPick(e.id, '')} className="indent" />)}
      </React.Fragment> })}</List>
    {q.trim() && <List><Row icon="plus" color="#30d158" title={'Exercice libre « ' + q.trim() + ' »'} sub="Pas dans la liste ? Créez-le avec ce nom" onClick={() => onPick('free', q.trim())} /></List>}
    {!L.length && !q.trim() && <Empty>Aucun exercice.</Empty>}
  </Sheet>
}
function PainWarn({ ex, zones, onSwap }) {
  const h = hits(ex, zones); if (!h.length) return null
  const a = altFor(ex, zones)
  return <div className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--warn, #ff9f0a)' }}>
    <span>⚠ Sollicite {h.map(z => (ZONE[z] || z).toLowerCase()).join(', ')} (douleur déclarée)</span>
    {a && <button className="btn tinted small" style={{ minHeight: 0, padding: '3px 8px' }} onClick={() => onSwap(a)}>Remplacer par {EX[a].label}</button>}
  </div>
}
const Tools = ({ i, n, onMove, onDel, onDrag }) => <>
  {onDrag && <span role="button" aria-label="Faire glisser pour déplacer" title="Faire glisser pour changer l’ordre" onPointerDown={onDrag}
    style={{ touchAction: 'none', cursor: 'grab', width: 34, height: 34, display: 'grid', placeItems: 'center', fontSize: 20, color: 'var(--ink-3)', userSelect: 'none' }}>≡</span>}
  <button className="icon-btn" aria-label="Monter" disabled={i === 0} onClick={() => onMove(-1)} style={{ width: 30, height: 30 }}>↑</button>
  <button className="icon-btn" aria-label="Descendre" disabled={i === n - 1} onClick={() => onMove(1)} style={{ width: 30, height: 30 }}>↓</button>
  <button className="icon-btn" aria-label="Supprimer" onClick={onDel} style={{ width: 30, height: 30 }}><Icon name="trash" size={16} /></button>
</>
const WhoSeg = ({ b, names, onChange }) => <div className="seg" style={{ margin: 0, flex: 1, minWidth: 170 }}>{[['A', names.A], ['B', names.B], ['AB', 'Les deux']].map(([w, l]) => <button key={w} aria-pressed={(b.w || 'A') === w} onClick={() => onChange({ ...b, w })}>{l}</button>)}</div>
const num = (v, d = 0) => { const n = parseNum(v); return n == null ? d : n }

function BlockEditor({ b, i, n, duo, names, zones, onChange, onMove, onDel, onDrag }) {
  const e = EX[b.ex] || {}, strength = STRENGTH.includes(e.cat), sets = Math.max(1, +b.sets || 1)
  const per = !!b.setTargets
  const setKeys = (e.m || []).filter(k => k !== 'time' || !strength).filter(k => k !== 'rounds')
  const swap = (ex, name = '') => onChange({ ...b, ex, name, target: defaultTarget(ex), setTargets: undefined })
  return <div className="row stack">
    <div className="row-gap"><ExSelect value={b.ex} name={b.name} onChange={swap} /><Tools i={i} n={n} onMove={onMove} onDel={onDel} onDrag={onDrag} /></div>
    {b.ex === 'free' && <input style={inp} placeholder="Nom de l’exercice (ex. gainage latéral)" value={b.name} onChange={ev => onChange({ ...b, name: ev.target.value })} />}
    <PainWarn ex={b.ex} zones={zones} onSwap={swap} />
    {!per && <TargetFields key={b.ex} ex={b.ex} target={b.target || {}} strength={strength} onChange={t => onChange({ ...b, target: t })} />}
    {per && <div className="glass" style={{ borderRadius: 10, padding: 6 }}>
      {Array.from({ length: sets }, (_, k) => { const t = { ...b.target, ...(b.setTargets[k] || {}) }; return <div key={k + b.ex} className="row-gap small" style={{ gap: 6, marginBottom: 4 }}>
        <span className="faint num" style={{ width: 52 }}>Série {k + 1}</span>
        {setKeys.map(key => <input key={key} style={{ ...inp, width: 0, flex: 1 }} {...(key === 'time' ? TIME : { inputMode: 'decimal' })} placeholder={METRICS[key][1]} aria-label={METRICS[key][0] + ' série ' + (k + 1)} defaultValue={fmtVal(key, t[key])}
          onBlur={ev => { const v = readVal(key, ev.target.value); if (v === undefined) return; const st = [...b.setTargets]; st[k] = { ...(st[k] || {}), [key]: v }; onChange({ ...b, setTargets: st }) }} />)}
      </div> })}
      <div className="tiny faint">Pyramide, séries dégressives… chaque série a son objectif ({setKeys.map(k => METRICS[k][1]).join(', ')}).</div>
    </div>}
    <div className="row-gap small">
      <span>Séries</span><input style={{ ...inp, width: 44 }} inputMode="numeric" value={b.sets} onChange={ev => onChange({ ...b, sets: ev.target.value, setTargets: b.setTargets ? Array.from({ length: Math.max(1, +ev.target.value || 1) }, (_, k) => b.setTargets[k] || {}) : undefined })} />
      <span>Récup</span><input style={{ ...inp, width: 56 }} {...TIME} defaultValue={fmt(b.rest)} onBlur={ev => { const v = parseT(ev.target.value); onChange({ ...b, rest: Number.isNaN(v) || v == null ? 0 : v }) }} />
      {strength && <><span>Tempo</span><input style={{ ...inp, width: 64 }} placeholder="3-1-1" value={b.tempo || ''} onChange={ev => onChange({ ...b, tempo: ev.target.value })} title="Descente – pause – montée, en secondes" /></>}
      {sets > 1 && <label className="row-gap tiny" style={{ gap: 4 }}><input type="checkbox" checked={per} onChange={ev => onChange({ ...b, setTargets: ev.target.checked ? Array.from({ length: sets }, () => ({ ...b.target })) : undefined })} />Séries différentes</label>}
      {duo && <WhoSeg b={b} names={names} onChange={onChange} />}
    </div>
    <input style={inp} placeholder="Consigne (facultatif) : allure, zone, technique…" value={b.note || ''} onChange={ev => onChange({ ...b, note: ev.target.value })} />
  </div>
}

function GroupEditor({ b, i, n, duo, names, zones, onChange, onMove, onDel, onDrag }) {
  const F = FORMATS[b.fmt] || {}, timed = b.fmt === 'tabata' || b.fmt === 'interval'
  const setItem = (j, it) => onChange({ ...b, items: b.items.map((x, k) => k === j ? it : x) })
  const P = ({ label, k, time, w = 52 }) => <><span>{label}</span><input style={{ ...inp, width: w }} {...(time ? TIME : { inputMode: 'numeric' })} defaultValue={time ? fmt(b[k]) : b[k]} key={b.fmt + k}
    onBlur={ev => { const v = time ? parseT(ev.target.value) : num(ev.target.value, b[k]); onChange({ ...b, [k]: Number.isNaN(v) || v == null ? b[k] : v }) }} /></>
  return <div className="row stack" style={{ background: 'var(--accent-soft)', borderLeft: '3px solid var(--accent)' }}>
    <div className="row-gap">
      <select value={b.fmt} onChange={ev => onChange({ ...newGroup(ev.target.value), items: b.items, w: b.w })} style={{ ...inp, flex: 1, fontWeight: 600, appearance: 'auto' }}>{Object.entries(FORMATS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}</select>
      <Tools i={i} n={n} onMove={onMove} onDel={onDel} onDrag={onDrag} /></div>
    <div className="small muted">{F.hint}</div>
    <div className="row-gap small">
      {(b.fmt === 'circuit' || b.fmt === 'superset') && <><P label="Tours" k="rounds" />{b.fmt === 'circuit' && <P label="Récup entre exercices" k="restItem" time />}<P label="Récup après le tour" k="rest" time /></>}
      {b.fmt === 'emom' && <P label="Minutes" k="minutes" />}
      {b.fmt === 'amrap' && <><P label="Durée (min)" k="minutes" /><span>Objectif</span><input style={{ ...inp, width: 52 }} inputMode="numeric" defaultValue={(b.target || {}).rounds || ''} onBlur={ev => onChange({ ...b, target: { ...b.target, rounds: num(ev.target.value, null) } })} /><span>tours</span></>}
      {timed && <><P label="Tours" k="rounds" /><P label="Effort (s)" k="work" /><P label="Récup (s)" k="rest" /></>}
      {duo && <WhoSeg b={b} names={names} onChange={onChange} />}
    </div>
    {b.items.map((it, j) => <div key={j} style={{ paddingLeft: 10, borderLeft: '1px dashed var(--sep)', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div className="row-gap"><span className="tiny faint">{String.fromCharCode(97 + j)}.</span><ExSelect value={it.ex} name={it.name} onChange={(ex, name = '') => setItem(j, { ...it, ex, name, target: defaultTarget(ex, true) })} />
        <button className="icon-btn" aria-label="Retirer l’exercice du bloc" disabled={b.items.length < 2} onClick={() => onChange({ ...b, items: b.items.filter((_, k) => k !== j) })} style={{ width: 30, height: 30 }}><Icon name="close" size={14} /></button></div>
      {it.ex === 'free' && <input style={inp} placeholder="Nom de l’exercice" value={it.name} onChange={ev => setItem(j, { ...it, name: ev.target.value })} />}
      <PainWarn ex={it.ex} zones={zones} onSwap={ex => setItem(j, { ...it, ex, target: defaultTarget(ex, true) })} />
      <TargetFields key={it.ex} ex={it.ex} target={it.target || {}} hide={timed || b.fmt === 'amrap' || b.fmt === 'emom' ? ['time'] : []} onChange={t => setItem(j, { ...it, target: t })} />
    </div>)}
    <button className="btn plain small" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...b, items: [...b.items, { ex: 'burpee', name: '', target: defaultTarget('burpee', true), note: '' }] })}><Icon name="plus" size={14} />Exercice dans ce bloc</button>
  </div>
}

/** Bibliothèque : séances types + modèles personnels */
function LibrarySheet({ tpls, onPick, onDelTpl, onClose, page, back, cat0 }) {
  const [cat, setCat] = useState(cat0 || ((tpls || []).length ? 'mine' : 'renfo'))
  const L = cat === 'mine' ? (tpls || []).map(t => ({ id: t.id, name: t.data.name, desc: t.data.blocks.map(b => isGroup(b) ? FORMATS[b.fmt].label + ' (' + b.items.map(exLabel).join(', ') + ')' : exLabel(b)).join(' · '), blocks: t.data.blocks, mine: true })) : LIBRARY.filter(t => t.cat === cat)
  const body = <>
    <Chips value={cat} onChange={setCat} label="Catégories" options={[['mine', 'Mes modèles'], ...LIB_CATS]} />
    {L.length ? <List>{L.map(t => <div className="row" key={t.id}><span className="label"><span className="t">{t.name}</span><span className="s">{t.desc}</span></span>
      <button className="btn tinted small" onClick={() => onPick(t)}>Choisir</button>
      {t.mine && <button className="icon-btn" aria-label="Supprimer le modèle" onClick={() => onDelTpl(t.id)}><Icon name="trash" size={16} /></button>}</div>)}</List>
      : <div className="glass card"><Empty icon="bolt">Aucun modèle personnel. Composez une séance puis « Enregistrer comme modèle ».</Empty></div>}
    <p className="foot">Une séance choisie reste modifiable : exercices, charges, séries, récupérations.</p>
  </>
  // Ouverte depuis un lien (« Bibliothèque ») : page entière, plutôt qu'une feuille par-dessus le formulaire
  if (page) return <Page back={back} title="Bibliothèque" subtitle="Séances types et mes modèles : choisissez-en une, puis ajustez-la avant de la lancer ou de la planifier.">
    {body}<button className="btn glass block" style={{ marginTop: 10 }} onClick={onClose}><Icon name="plus" size={18} />Composer une séance vide</button></Page>
  return <Sheet title="Bibliothèque de séances" onClose={onClose}>{body}</Sheet>
}

export function NewCustom() {
  const { teams, profile, user, reload } = useApp(), toast = useToast()
  const tpls = useLoad(() => api.journal.list('workout'), [])
  const pains = useLoad(() => profile.consent_health ? api.journal.list('pain') : [], [])
  const zones = activeZones(pains.data || [])
  const mine = activeTeams(teams, profile.id).filter(t => isDuo(t) && t.members.filter(m => !m.left_at).length === 2)
  const q = new URLSearchParams(location.hash.split('?')[1] || '')
  const { sessions } = useApp()
  const editing = q.get('edit') ? sessions.find(x => x.id === q.get('edit')) : null   // modifier une séance prévue
  const pre = useMemo(() => { if (editing) return { blocks: JSON.parse(JSON.stringify(editing.data.blocks || [])), title: editing.name, date: editing.session_date }
    try { const pf = JSON.parse(localStorage.getItem('hx-prefill') || 'null'); if (pf) { localStorage.removeItem('hx-prefill'); return Array.isArray(pf) ? { blocks: pf } : pf } } catch {} const t = q.get('tpl') && LIB[q.get('tpl')]; return t ? { blocks: t.blocks, title: t.name } : null }, [])
  const [f, setF] = useState({ title: (pre && pre.title) || '', format: editing && editing.team_id ? 'duo' : 'solo', team: (editing && editing.team_id) || (mine[0] ? mine[0].id : ''), date: q.get('date') || (pre && pre.date) || todayISO(), keeper: null })
  const [blocks, setBlocks] = useState(() => (pre && pre.blocks && pre.blocks.length) ? pre.blocks : [newBlock('run'), newBlock('ski'), newBlock('wb')])
  const [err, setErr] = useState(''), [lib, setLib] = useState(false), [libPage, setLibPage] = useState(q.get('lib') === '1'), [adding, setAdding] = useState(false)
  const team = f.format === 'duo' ? mine.find(t => t.id === f.team) : null
  const names = team ? { A: slotName(team, 'A'), B: slotName(team, 'B') } : { A: profile.display_name, B: '' }
  const upd = (i, b) => setBlocks(L => L.map((x, k) => k === i ? b : x))
  // Glisser-déposer : on maintient la poignée ≡ et on déplace l'exercice ; l'ordre change dès qu'on survole une autre carte
  const [drag, setDrag] = useState(null)
  function startDrag(i, e) {
    e.preventDefault(); let cur = i; setDrag(i)
    const mv = ev => {
      const y = ev.clientY, cards = [...document.querySelectorAll('[data-blk]')]; let t = cur
      cards.forEach((el, k) => { const r = el.getBoundingClientRect(); if (k !== cur && y > r.top + r.height * 0.25 && y < r.bottom - r.height * 0.25) t = k })
      if (t !== cur) { const from = cur; setBlocks(L => { const c = [...L]; const [x] = c.splice(from, 1); c.splice(t, 0, x); return c }); cur = t; setDrag(t) }
      if (y < 80) scrollBy(0, -12); else if (y > innerHeight - 120) scrollBy(0, 12)
    }
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setDrag(null) }
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const move = (i, d) => setBlocks(L => { const c = [...L]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); return c })
  const nSteps = useMemo(() => expand(blocks).length, [blocks])
  const future = f.date > todayISO()
  const painSwaps = useMemo(() => zones.length ? adaptBlocks(blocks, zones).swaps.filter(x => x.to) : [], [blocks, zones.join()])
  async function saveTpl() {
    const name = f.title.trim() || prompt('Nom du modèle ?'); if (!name) return
    try { await api.journal.add({ kind: 'workout', day: todayISO(), data: { name, blocks } }); tpls.reload(); toast('Modèle enregistré dans la bibliothèque') } catch (e) { toast('Enregistrement impossible : ' + e.message) }
  }
  async function create(mode) {
    setErr('')
    if (!blocks.length || !nSteps) return setErr('Ajoutez au moins un exercice')
    if (f.format === 'duo' && !team) return setErr('Choisissez votre duo')
    if (!f.date) return setErr('Choisissez une date')
    const bl = blocks.map(b => isGroup(b) ? { ...b, w: team ? b.w || 'A' : 'A' } : { ...b, sets: Math.max(1, +b.sets || 1), w: team ? b.w : 'A' })
    try {
      if (editing) {   // séance prévue modifiée : même séance, nouveaux exercices
        await api.sessions.save({ id: editing.id, team_id: team ? team.id : null, session_date: f.date, name: f.title.trim() || editing.name, athletes: team ? slotsOf(team) : { A: user.id, B: null },
          names: { A: names.A, B: team ? names.B : null }, data: { ...emptyCustom(bl, f.title.trim()), ...(editing.data.planDay ? { planDay: editing.data.planDay } : {}) } })
        await reload(['sessions'])
        if (mode === 'plan') { toast('Séance modifiée'); go('#/plan/historique', true) } else go('#/seance/' + editing.id + (mode === 'live' ? '/chrono' : '/temps'), true)
        return
      }
      const s = await api.sessions.save({ owner: user.id, team_id: team ? team.id : null, kind: 'entrainement', session_date: f.date,
        name: f.title.trim() || 'Séance du ' + frDate(f.date).slice(0, 5), athletes: team ? slotsOf(team) : { A: user.id, B: null },
        names: { A: names.A, B: team ? names.B : null }, timekeeper: f.keeper, plan: null, data: { ...emptyCustom(bl, f.title.trim()), ...((pre && pre.extra) || {}), ...(q.get('plan') ? { planDay: q.get('plan') } : {}) } })
      await reload(['sessions'])
      if (mode === 'plan') { toast('Séance planifiée le ' + frDate(f.date)); go(q.get('back') || '#/plan/historique', true) }
      else go('#/seance/' + s.id + (mode === 'live' ? '/chrono' : '/temps'), true)
    } catch (e) { setErr(e.message) }
  }
  if (libPage) return <LibrarySheet page cat0={q.get('cat')} back={q.get('back') || '#/plan/historique'} tpls={tpls.data} onClose={() => setLibPage(false)} onPick={t => { setBlocks(JSON.parse(JSON.stringify(t.blocks))); setF(x => ({ ...x, title: t.name })); setLibPage(false); scrollTo(0, 0) }}
    onDelTpl={async id => { if (confirm('Supprimer ce modèle ?')) { await api.journal.remove(id); tpls.reload() } }} />
  return <Page back={q.get('back') || '#/plan/historique'} title={editing ? 'Modifier la séance' : 'Séance personnalisée'} subtitle={editing ? 'Séance prévue le ' + frDate(editing.session_date) + ' : changez les exercices, la date ou le titre.' : 'Renfo, course, ateliers, circuits… avec vos objectifs. Planifiez-la ou lancez-la tout de suite.'}>
    <button className="btn tinted block" onClick={() => setLib(true)}><Icon name="cal" size={18} />Bibliothèque : séances types et mes modèles</button>
    <h2 className="sec">Séance</h2>
    <Seg value={f.format} onChange={v => setF({ ...f, format: v })} options={[['solo', 'Solo'], ['duo', 'Duo']]} />
    <List>
      <Field label="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Renfo bas du corps" /></Field>
      {f.format === 'duo' && <Field label="Duo"><select value={f.team} onChange={e => setF({ ...f, team: e.target.value })}>{mine.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
      <Field label="Date" sub={future ? 'Séance planifiée : elle apparaîtra dans votre programme ce jour-là' : null}><input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
    </List>
    <h2 className="sec">Exercices et objectifs <span className="faint small">· {nSteps} étape(s)</span></h2>
    {painSwaps.length > 0 && <div className="note small">Douleur déclarée : {painSwaps.length} exercice(s) la sollicitent. <button className="btn tinted small" onClick={() => setBlocks(adaptBlocks(blocks, zones).blocks)}>Tout adapter</button></div>}
    {blocks.map((b, i) => <div key={i + (b.fmt || b.ex)} data-blk={i} className="glass" style={{ borderRadius: 18, marginBottom: 10, overflow: 'hidden', outline: drag === i ? '2px solid var(--accent)' : 'none', transform: drag === i ? 'scale(1.01)' : 'none', transition: 'transform .1s' }}>
      <div className="tiny" style={{ padding: '8px 14px 0', fontWeight: 700, letterSpacing: '.04em', color: isGroup(b) ? 'var(--accent)' : 'var(--ink-3)' }}>{isGroup(b) ? 'BLOC · ' + (FORMATS[b.fmt] || {}).label.toUpperCase() : 'EXERCICE ' + (i + 1)}</div>
      {isGroup(b)
        ? <GroupEditor b={b} i={i} n={blocks.length} duo={!!team} names={names} zones={zones} onChange={x => upd(i, x)} onMove={d => move(i, d)} onDel={() => setBlocks(L => L.filter((_, k) => k !== i))} onDrag={e => startDrag(i, e)} />
        : <BlockEditor b={b} i={i} n={blocks.length} duo={!!team} names={names} zones={zones} onChange={x => upd(i, x)} onMove={d => move(i, d)} onDel={() => setBlocks(L => L.filter((_, k) => k !== i))} onDrag={e => startDrag(i, e)} />}
    </div>)}
    <List>
      <Row icon="plus" color="#30d158" title="Ajouter un exercice" sub="Séries, répétitions, charge, RIR, tempo…" onClick={() => setBlocks(L => [...L, newBlock(L.length && !isGroup(L[L.length - 1]) ? L[L.length - 1].ex : 'squat')])} />
      <Row icon="timer" color="#5e5ce6" title="Ajouter un bloc" sub="Circuit, superset, EMOM, AMRAP, Tabata, intervalles" onClick={() => setAdding(a => !a)} />
      {adding && <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{Object.entries(FORMATS).map(([k, F]) => <button key={k} className="btn glass small" onClick={() => { setBlocks(L => [...L, newGroup(k)]); setAdding(false) }}>{F.label}</button>)}</div>}
    </List>
    <p className="foot">Seules les mesures utiles à chaque exercice sont proposées (« + mesure » pour en ajouter). RIR = répétitions gardées en réserve. Les Tabata et intervalles s’enchaînent automatiquement dans le chrono.</p>
    <h2 className="sec">Qui enregistre les temps ?</h2>
    <KeeperPicker value={f.keeper} onChange={k => setF({ ...f, keeper: k })} exclude={[user.id]} />
    {err && <p className="err">{err}</p>}
    {future
      ? <><button className="btn block" style={{ marginTop: 16 }} onClick={() => create('plan')}><Icon name="cal" size={18} />{editing ? 'Enregistrer (le ' + frDate(f.date).slice(0, 5) + ')' : 'Planifier le ' + frDate(f.date).slice(0, 5)}</button>
        <button className="btn glass block" style={{ marginTop: 8 }} onClick={saveTpl}>Enregistrer comme modèle</button></>
      : <><button className="btn block" style={{ marginTop: 16 }} onClick={() => create('live')}><Icon name="play" size={18} />Lancer le chrono</button>
        <div className="row-gap" style={{ marginTop: 8 }}>
          <button className="btn glass" style={{ flex: 1 }} onClick={() => create('after')}>Saisir après coup</button>
          <button className="btn glass" style={{ flex: 1 }} onClick={saveTpl}>Enregistrer comme modèle</button>
        </div></>}
    {lib && <LibrarySheet tpls={tpls.data} onClose={() => setLib(false)} onPick={t => { setBlocks(JSON.parse(JSON.stringify(t.blocks))); setF(x => ({ ...x, title: t.name })); setLib(false) }}
      onDelTpl={async id => { if (confirm('Supprimer ce modèle ?')) { await api.journal.remove(id); tpls.reload() } }} />}
  </Page>
}

// ---------------------------------------------------------------- chrono
const buzz = () => { try { navigator.vibrate && navigator.vibrate(180) } catch {} try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = buzz.c || (buzz.c = new C()), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.18) } catch {} }
function useNow(on) { const [n, setN] = useState(Date.now()); useEffect(() => { if (!on) return; const t = setInterval(() => setN(Date.now()), 200); return () => clearInterval(t) }, [on]); return n }
function DoneForm({ st, onSave, compact, withTime, slot, partner }) {
  const t = st.target || {}, d0 = st.done || {}
  const [v, setV] = useState({ meters: d0.meters ?? t.meters ?? '', reps: d0.reps ?? (st.ex === 'amrap' ? '' : t.reps ?? ''), load: d0.load ?? t.load ?? '', cal: d0.cal ?? t.cal ?? '', rounds: d0.rounds ?? '', rpe: (slot ? rpeOf(d0, slot) : d0.rpe) ?? 7, time: (d0.time ?? doneOf(st).time) != null ? fmt(d0.time ?? doneOf(st).time) : '' })
  // Champs : ceux de l'objectif, ceux déjà saisis, ceux de l'exercice, et ceux ajoutés à la main (+ Charge…)
  const [extra, setExtra] = useState([])
  const def = defaultTarget(st.ex) || {}
  const ALL = ['meters', 'cal', 'reps', 'load']
  const keys = st.ex === 'amrap' ? ['rounds', 'reps'] : ALL.filter(k => t[k] != null || d0[k] != null || def[k] != null || extra.includes(k))
  const addable = st.ex === 'amrap' ? [] : ALL.filter(k => !keys.includes(k))
  // Allure en direct (course : min/km ; rameur, SkiErg, vélo : /500 m)
  const tSec = withTime ? parseT(v.time) : d0.time, m = parseNum(v.meters)
  const pace = tSec > 0 && m > 0 ? (st.ex === 'run' || (EX[st.ex] || {}).cat === 'run' ? fmt(tSec / (m / 1000)) + ' /km' : ['ski', 'row', 'bike'].includes(st.ex) ? fmt(tSec / (m / 500)) + ' /500 m' : null) : null
  const unit = k => k === 'meters' ? ' (m)' : k === 'load' ? ' (kg)' : k === 'cal' ? ' (kcal)' : ''
  return <div>
    {withTime && <label className="tiny muted" style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 6 }}>Temps réalisé (min:s)<input style={inp} {...TIME} value={v.time} onChange={e => setV({ ...v, time: maskT(e.target.value) })} /></label>}
    {keys.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: `repeat(${keys.length}, 1fr)`, gap: 6 }}>{keys.map(k => <label key={k} className="tiny muted" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{st.ex === 'amrap' && k === 'reps' ? 'Reps en plus' : METRICS[k][0] + unit(k) + ' réalisé(e)'}<input style={inp} inputMode="decimal" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></label>)}</div>}
    {addable.length > 0 && <div className="row-gap" style={{ marginTop: 6 }}>{addable.map(k => <button key={k} type="button" className="btn plain small" style={{ padding: '2px 6px' }} onClick={() => setExtra([...extra, k])}>+ {METRICS[k][0]}</button>)}</div>}
    {pace && <div className="small" style={{ marginTop: 6 }}>Allure : <b className="num">{pace}</b>{t.time && t.meters ? <span className="muted"> · visée {fmt(t.time / (t.meters / (st.ex === 'run' ? 1000 : 500)))}</span> : ''}</div>}
    <div className="row-gap small" style={{ marginTop: 6 }}><span>{slot ? 'Mon effort ressenti' : 'Effort ressenti'}</span><input type="range" min="1" max="10" value={v.rpe} onChange={e => setV({ ...v, rpe: +e.target.value })} style={{ flex: 1 }} aria-label="Effort ressenti" /><b className="num">{v.rpe}/10</b></div>
    {slot && partner && <div className="tiny muted">{partner.name} : {rpeOf(d0, partner.slot) != null ? rpeOf(d0, partner.slot) + '/10' : 'pas encore noté'} (chacun note le sien)</div>}
    <button className={'btn block ' + (compact ? 'small' : '')} style={{ marginTop: 8 }} onClick={() => { const base = { ...d0, ...(withTime ? { time: tSec > 0 ? tSec : null } : d0.time != null ? { time: d0.time } : {}), meters: parseNum(v.meters), reps: parseNum(v.reps), load: parseNum(v.load), cal: parseNum(v.cal), rounds: parseNum(v.rounds) }; onSave(slot ? withRpe(base, slot, v.rpe) : { ...base, rpe: v.rpe }) }}>Valider</button>
  </div>
}
export function CustomChrono({ s, commit, who, undo, canUndo, keeperOnly }) {
  const d = s.data, steps = d.steps || []
  const started = d.startedAt != null
  const cur = steps.findIndex(x => x.e == null), finished = started && cur < 0
  const pendingDone = steps.findIndex(x => x.e != null && !x.done)
  const now = useNow(started && !finished)
  const t = started ? now - d.startedAt : 0
  const cl = () => JSON.parse(JSON.stringify(d))
  const rel = () => Date.now() - d.startedAt
  const st = cur >= 0 ? steps[cur] : null, prev = cur > 0 ? steps[cur - 1] : cur < 0 ? steps[steps.length - 1] : null
  const restLeft = st && st.s == null && prev && prev.e != null ? (prev.window ? prev.window - (t - prev.s) / 1000 : prev.rest ? prev.rest - (t - prev.e) / 1000 : null) : null
  const nm = w => w === 'AB' ? 'Les deux' : who(w)
  // Atelier Hyrox en duo : rappel des relais prévus dans le plan de course de l'équipe
  const { teams, profile, settings } = useApp(), team = s.team_id ? teams.find(x => x.id === s.team_id) : null
  const chronoSlot = s.athletes && s.athletes.B ? (s.athletes.A === profile.id ? 'A' : s.athletes.B === profile.id ? 'B' : null) : null
  const relaysOf = ex => team && STATION[ex] ? planRelays(normPlan(team.plan), ex) : []
  // Relais pointés pendant un exercice fait à deux (comme sur une séance Hyrox)
  const relayable = x => !!(s.athletes && s.athletes.B && x.w === 'AB' && !x.auto && !x.window && !x.hold)
  const firstW = x => (relaysOf(x.ex)[0] || {}).w || 'A'
  const openRel = x => x.relays && x.relays.length && x.relays[x.relays.length - 1].e == null ? x.relays[x.relays.length - 1] : null
  // Enchaînement automatique (Tabata, intervalles, EMOM, AMRAP) : fin d'effort et départ après la récupération
  const lock = useRef(null)
  useEffect(() => {
    if (!started || finished || !st) return
    const key = cur + ':' + (st.s == null ? 's' : 'e')
    if (lock.current === key) return
    if (st.s != null && st.e == null && st.auto && st.target.time && (t - st.s) / 1000 >= st.target.time) {
      lock.current = key; if (!beepsOn(settings)) buzz(); const x = cl(); x.steps[cur].e = st.s + st.target.time * 1000; commit(x)
    } else if (st.s == null && st.autoStart && prev && prev.e != null && restLeft != null && restLeft <= 0) {
      lock.current = key; if (!beepsOn(settings)) buzz(); const x = cl(); x.steps[cur].s = prev.window ? prev.s + prev.window * 1000 : prev.e + (prev.rest || 0) * 1000; commit(x)
    }
  }, [now])
  // Apple Watch : écran publié pour la montre, boutons de la montre appliqués ici, FC en direct
  const live = useMemo(() => customView(s, who, { stepLabel, exLabel, relaysOf, team: team ? normPlan(team.plan) : null }), [s.data, s.athletes, team])
  const liveHr = useWatchLink(s, live, d, commit, profile)
  if (!started) return <div className="glass card center">
    <div className="clock num">0:00</div>
    <p className="muted">{steps.length} étape(s) : {[...new Set(steps.map(exLabel))].join(', ')}</p>
    <button className="btn green block" style={{ minHeight: 70, fontSize: 20 }} onClick={() => { unlockAudio(); commit({ ...cl(), startedAt: Date.now() }) }}><Icon name="play" />Départ</button>
  </div>
  return <>
    <div className="glass card" onPointerDownCapture={unlockAudio}>
      <div className="clock num">{fmt(finished ? customSummary(s).total : t / 1000)}</div>
      {!finished && <LiveHR s={s} hr={liveHr} who={who} />}
      <div className="progress"><i style={{ width: ((cur < 0 ? steps.length : cur) / steps.length * 100) + '%' }} /></div>
      {st ? <>
        {st.grp && <div className="badge accent" style={{ marginBottom: 4 }}>{st.grp.label}{st.auto || st.autoStart ? ' · enchaînement automatique' : ''}</div>}
        <div className="cur">{stepLabel(st)}{techOf(st.ex) && <TechButton ex={st.ex} label={exLabel(st)} />}</div>
        {/^Jeu de cartes/.test(exLabel(st)) && <a className="btn glass block" style={{ marginTop: 6 }} href="#/seance/jeu" onClick={() => { const c = loadGameCfg(); if (!c.at || c.src !== s.id) saveGameCfg({ moves: movesFromText(exLabel(st)), players: [s.athletes && who('A'), s.athletes && s.athletes.B && who('B')].filter(Boolean), at: Date.now(), src: s.id }) }}>🃏 Tirer les cartes virtuelles</a>}
        <div className="cur-sub">Objectif : {st.hold && st.target.time ? (st.ex === 'amrap' ? 'max de tours en ' + fmt(st.target.time) + (st.target.rounds ? ' (visez ' + st.target.rounds + ')' : '') : fmtTarget({ ...st.target, time: null }).replace('—', 'effort') + ' en ' + fmt(st.target.time)) : fmtTarget(st.target)}{st.tempo ? ' · tempo ' + st.tempo : ''}{hasB(s) ? ' · ' + nm(st.w) : ''}{st.note ? ' · ' + st.note : ''}</div>
        {relaysOf(st.ex).length > 1 && <div className="small center" style={{ margin: '4px 0' }}>Relais prévus : {relaysOf(st.ex).map((r, k) => <span key={k}>{k ? ' · ' : ''}<b>{who(r.w)}</b> {r.label}</span>)}</div>}
        {steps[cur + 1] && <div className="tiny muted center">Ensuite : {stepLabel(steps[cur + 1])}</div>}
        {st.s == null ? <>
          {restLeft != null && (prev.window || prev.rest) > 0 && (() => { const restT = prev.window ? prev.window - (prev.e - prev.s) / 1000 : prev.rest; return <RelayBeeper k={'rest' + cur} e={restT - restLeft} T={restT} mid={false} /> })()}
          {restLeft != null && <div className={'center num ' + (restLeft > 0 ? '' : 'good')} style={{ fontSize: 30, fontWeight: 700, marginBottom: 8 }}>{restLeft > 0 ? 'Récup ' + fmt(restLeft) : 'C’est reparti !'}</div>}
          {relayable(st) ? <div className="pad">{(() => { const f = firstW(st); return [f, f === 'A' ? 'B' : 'A'].map((w, k) => <button key={w} className={'btn ' + (w === 'B' ? 'who-b' : 'who-a')} onClick={() => { const x = cl(), t0 = rel(); x.steps[cur].s = t0; x.steps[cur].relays = [{ w, s: t0, e: null }]; commit(x) }}>Départ {who(w)}<small>{k === 0 && relaysOf(st.ex).length ? 'premier relais (plan)' : exLabel(st)}</small></button>) })()}
            <button className="btn green full small" style={{ minHeight: 44 }} onClick={() => { const x = cl(); x.steps[cur].s = rel(); commit(x) }}>Démarrer sans pointer les relais</button></div>
          : <div className="pad"><button className="btn green full" onClick={() => { const x = cl(); x.steps[cur].s = rel(); commit(x) }}><Icon name="play" />Démarrer<small>{exLabel(st)}</small></button></div>}
        </> : <>
          <div className="center num" style={{ fontSize: 34, fontWeight: 700 }}>{st.auto && st.target.time ? <>{fmt(Math.max(0, st.target.time - (t - st.s) / 1000))}<span className="muted small"> restant</span></> : <>{fmt((t - st.s) / 1000, true)}{st.target.time ? <span className="muted small"> / {fmt(st.target.time)}</span> : ''}</>}</div>
          {st.auto && st.target.time > 0 && <RelayBeeper k={'auto' + cur} e={(t - st.s) / 1000} T={st.target.time} />}
          {st.window && <div className="center small muted">Minute en cours : {fmt(Math.max(0, st.window - (t - st.s) / 1000))} avant la suivante</div>}
          {openRel(st) && (() => { const o2 = openRel(st), n = st.relays.length, nx = relaysOf(st.ex)[n], ow = o2.w === 'A' ? 'B' : 'A'; return <>
            {team && STATION[st.ex] && <RelayBeeper k={cur + ':' + n} e={(t - o2.s) / 1000} T={relayObjective(normPlan(team.plan), st.ex, n - 1, o2.w)} />}
            <div className="center small" style={{ marginTop: 4 }}>Relais {n} : <b>{who(o2.w)}</b> depuis <span className="num">{fmt((t - o2.s) / 1000)}</span>{relaysOf(st.ex)[n - 1] ? <span className="muted"> · prévu {relaysOf(st.ex)[n - 1].label}</span> : ''}</div>
            <div className="pad" style={{ marginTop: 8 }}><button className={'btn ' + (ow === 'B' ? 'who-b' : 'who-a')} onClick={() => { const x = cl(), t1 = rel(), rs = x.steps[cur].relays; rs[rs.length - 1].e = t1; rs.push({ w: ow, s: t1, e: null }); commit(x) }}>Relais → {who(ow)}<small>{nx ? (nx.w === ow ? 'prévu ' + nx.label : 'hors plan') : relaysOf(st.ex).length ? 'au-delà du plan' : ''}</small></button>
              <button className="btn red" onClick={() => { const x = cl(), t1 = rel(), rs = x.steps[cur].relays; rs[rs.length - 1].e = t1; x.steps[cur].e = t1; commit(x) }}>Terminé<small>fin du dernier relais</small></button></div>
          </> })()}
          {!openRel(st) && <div className="pad" style={{ marginTop: 10 }}><button className="btn red full" onClick={() => { const x = cl(); x.steps[cur].e = rel(); commit(x) }}>Terminé<small>enregistrer le temps</small></button></div>}
        </>}
      </> : <div className="center"><div className="cur">Séance terminée</div><div className="cur-sub">Durée totale {fmt(customSummary(s).total)}</div>
        <a className="btn" href={'#/seance/' + s.id + (keeperOnly ? '/temps' : '/stats')}>{keeperOnly ? 'Voir les résultats' : 'Voir l’analyse'}</a>
        {!keeperOnly && <div className="row-gap" style={{ marginTop: 8, justifyContent: 'center' }}><a className="btn glass small" href="#/plan"><Icon name="cal" size={14} />Programme</a><a className="btn glass small" href="#/moi/etirements"><Icon name="leaf" size={14} />Étirements</a><a className="btn glass small" href="#/moi/sante?t=forme"><Icon name="spark" size={14} />Forme</a></div>}</div>}
    </div>
    {pendingDone >= 0 && <div className="glass card"><div className="small" style={{ marginBottom: 6 }}><b>{stepLabel(steps[pendingDone])}</b> en {fmt(doneOf(steps[pendingDone]).time)} : qu’avez-vous réalisé ?</div>
      <DoneForm key={pendingDone} st={steps[pendingDone]} compact slot={chronoSlot} partner={chronoSlot ? { slot: chronoSlot === 'A' ? 'B' : 'A', name: who(chronoSlot === 'A' ? 'B' : 'A') } : null} onSave={v => { const x = cl(); x.steps[pendingDone].done = v; commit(x) }} /></div>}
    <div className="row-gap"><button className="btn glass small" disabled={!canUndo} onClick={undo}><Icon name="undo" size={16} />Annuler</button>{started && !finished && <><BeepToggle /><BeepTest /><VoiceToggle /><VoiceCoach view={live.view} /></>}<span className="spacer" />
      {st && <button className="btn plain small" onClick={() => { const x = cl(); const k = cur; if (x.steps[k].s == null) x.steps[k].s = rel(); x.steps[k].e = x.steps[k].s; x.steps[k].done = { skipped: true }; commit(x) }}>Passer l’étape</button>}
      <span className="small muted">Étape {Math.min(steps.length, cur < 0 ? steps.length : cur + 1)}/{steps.length}</span></div>
    <List>{steps.map((x, i) => { const dn = doneOf(x), a = achievement(x); return <Row key={i} title={stepLabel(x)} sub={'Objectif ' + fmtTarget(x.target)} value={x.e != null ? <span className={a == null ? '' : a >= 1 ? 'good' : a < 0.9 ? 'bad' : 'even'}>{fmt(dn.time)}{a != null ? ' · ' + pct(a) : ''}</span> : i === cur ? '…' : ''} /> })}</List>
  </>
}

// ---------------------------------------------------------------- réalisé (saisie / correction)
/** Exercice (et relais) en cours à t secondes */
function stepAt(s, t, who) {
  const ms = t * 1000, L = s.data.steps || [], k = L.findIndex(x => x.s != null && x.e != null && ms >= x.s && ms <= x.e)
  if (k < 0) { const nx = L.find(x => x.s != null && x.s > ms); return nx ? 'Récupération avant ' + stepLabel(nx) : 'Hors exercice' }
  const rs = L[k].relays || [], j = rs.findIndex(r => r.s != null && r.e != null && ms >= r.s && ms <= r.e)
  return stepLabel(L[k]) + (j >= 0 ? ` · relais ${j + 1} (${who(rs[j].w)})` : '')
}
/** Résumé des relais d'une étape : « Pierre 3 relais 2:10 · Marine 2 relais 1:58 » */
export function relaySplit(x) {
  const o = { A: { n: 0, t: 0, q: 0 }, B: { n: 0, t: 0, q: 0 } }
  ;(x.relays || []).forEach(r => { if (!o[r.w]) return; o[r.w].n++; if (r.s != null && r.e != null) o[r.w].t += (r.e - r.s) / 1000; if (+r.q > 0 && r.u !== 's') o[r.w].q += +r.q })
  return o
}
const unitOfStep = x => { const t = x.target || {}; return t.meters != null ? ' m' : t.reps != null ? ' reps' : t.cal != null ? ' kcal' : '' }
const UNITS = [['m', 'mètres'], ['reps', 'reps'], ['s', 'secondes'], ['kcal', 'kcal']]
const uTxt = u => u === 's' ? ' s' : u === 'reps' ? ' reps' : u === 'kcal' ? ' kcal' : ' m'
/** Corriger les relais d'une étape faite à deux : découpage rapide (« X commence, relais tous les N ») puis relais un par un */
function StepRelays({ x, who, onChange }) {
  const [L, setL] = useState(() => (x.relays || []).map(r => ({ ...r })))
  const [u, setU] = useState(() => relayUnit(x))
  const total = stepTotal(x, u)
  const [g, setG] = useState({ first: (x.relays && x.relays[0] && x.relays[0].w) || 'A', every: u === 's' ? 30 : u === 'reps' ? 10 : u === 'm' ? (total >= 500 ? 250 : 10) : 10 })
  const [dirty, setDirty] = useState(false)
  const upd = f => { setL(f); setDirty(true) }
  const sum = L.reduce((a, r) => a + (+r.q || 0), 0)
  const short = n => (who(n) || n).split(' ')[0]
  return <div style={{ marginBottom: 10 }}>
    <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Relais</div>
    <div className="row-gap small" style={{ gap: 6, marginBottom: 6 }}><span className="muted">Compter en</span>
      <div className="seg" style={{ margin: 0, flex: 1 }}>{UNITS.map(([k, l]) => <button type="button" key={k} aria-pressed={u === k} style={{ fontSize: 13, padding: '6px 4px' }} onClick={() => { setU(k); upd(A => A.map(r => ({ ...r, u: k }))) }}>{l}</button>)}</div></div>
    <div className="glass card" style={{ padding: 10, marginBottom: 8 }}>
      <div className="tiny muted" style={{ marginBottom: 6 }}>Découpage rapide</div>
      <div className="row-gap small" style={{ gap: 6 }}>
        <div className="seg" style={{ margin: 0, width: 132 }}>{['A', 'B'].map(w => <button type="button" key={w} aria-pressed={g.first === w} style={{ fontSize: 13, padding: '6px 4px' }} onClick={() => setG({ ...g, first: w })}>{short(w)}</button>)}</div>
        <span className="muted">commence, relais tous les</span>
        <input inputMode="decimal" style={{ ...inp, width: 64, padding: '6px 8px' }} value={g.every} onChange={e => setG({ ...g, every: e.target.value })} aria-label="Relais tous les" /><span className="muted">{uTxt(u).trim()}</span>
      </div>
      <button type="button" className="btn tinted small block" style={{ marginTop: 8 }} disabled={!total} onClick={() => upd(genRelays(g.first, +String(g.every).replace(',', '.'), total, u))}>
        {total ? `Découper ${total}${uTxt(u)} en relais` : 'Saisissez d’abord le réalisé (' + uTxt(u).trim() + ')'}</button>
    </div>
    {L.map((r, k) => <div key={k} className="row-gap small" style={{ flexWrap: 'nowrap', gap: 6, marginBottom: 4 }}>
      <span className="num muted" style={{ width: 16 }}>{k + 1}</span>
      <div className="seg" style={{ margin: 0, width: 120, flexShrink: 0 }}>{['A', 'B'].map(w => <button type="button" key={w} aria-pressed={r.w === w} style={{ fontSize: 13, padding: '6px 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => upd(A => A.map((z, j) => j === k ? { ...z, w } : z))}>{short(w)}</button>)}</div>
      <input inputMode="decimal" style={{ ...inp, width: 60, padding: '6px 8px' }} value={r.q ?? ''} placeholder={uTxt(u).trim()} aria-label={'Quantité du relais ' + (k + 1)} onChange={e => { const v = e.target.value.replace(',', '.'); upd(A => A.map((z, j) => j === k ? { ...z, q: v === '' ? null : v, u } : z)) }} />
      <span className="tiny muted" style={{ width: 30 }}>{uTxt(u).trim()}</span>
      <span className="num muted" style={{ flex: 1, textAlign: 'right' }}>{r.s != null && r.e != null && !dirty ? (r.est ? '≈' : '') + fmt((r.e - r.s) / 1000) : ''}</span>
      <button type="button" className="btn plain small" style={{ padding: '2px 6px', color: 'var(--bad)' }} aria-label={'Supprimer le relais ' + (k + 1)} onClick={() => upd(A => A.filter((_, j) => j !== k))}>✕</button>
    </div>)}
    <div className="row-gap small" style={{ marginTop: 4 }}>
      <button type="button" className="btn plain small" style={{ padding: '2px 0' }} onClick={() => upd(A => [...A, { w: A.length ? (A[A.length - 1].w === 'A' ? 'B' : 'A') : g.first, q: null, u }])}>+ Ajouter un relais</button>
      <span className="spacer" />{L.length > 0 && <span className={'num ' + (total && Math.abs(sum - total) > 0.01 ? 'bad' : 'muted')}>Total {Math.round(sum * 100) / 100}{total ? ' / ' + total : ''}{uTxt(u)}</span>}
    </div>
    {dirty && <button type="button" className="btn small block" style={{ marginTop: 6 }} onClick={() => {
      const R = L.map(r => ({ w: r.w, q: r.q === '' || r.q == null ? null : +r.q, u }))
      // Relais chronométrés : on garde leurs vrais temps tant qu'on ne change que les noms ou les quantités
      const keep = L.length && L.every(r => r.s != null && r.e != null && !r.est)
      onChange(keep ? L.map((r, k) => ({ ...r, ...R[k] })) : timeRelays(x, R)); setDirty(false) }}>Enregistrer les relais</button>}
    {!dirty && L.some(r => r.est) && <div className="tiny muted" style={{ marginTop: 4 }}>≈ durées estimées au prorata des quantités (relais non chronométrés).</div>}
  </div>
}
const relSum = (x, who) => { if (!x.relays || !x.relays.length) return ''; const o = relaySplit(x), u = x.relays[0].u || ''; return ' · relais : ' + ['A', 'B'].filter(w => o[w].n).map(w => `${who ? who(w) : w} ${o[w].n}×${o[w].q ? ' ' + Math.round(o[w].q) + uTxt(u) : ''} ${fmt(o[w].t)}`).join(' · ') }

export function CustomResults({ s, commit, patch, keeperOnly, who }) {
  const { reload, profile } = useApp()
  // En duo : chacun note son propre ressenti
  const mySlot = hasB(s) ? (s.athletes.A === profile.id ? 'A' : s.athletes.B === profile.id ? 'B' : null) : null
  const partner = mySlot ? { slot: mySlot === 'A' ? 'B' : 'A', name: who(mySlot === 'A' ? 'B' : 'A') } : null
  const [allRpe, setAllRpe] = useState(7), [perEx, setPerEx] = useState(null)
  const d = s.data, steps = d.steps || []
  const [open, setOpen] = useState(null)
  const sum = customSummary(s)
  const setDone = (i, v) => { const x = JSON.parse(JSON.stringify(d)); x.steps[i].done = v; commit(x) }
  const [adding, setAdding] = useState(false)
  const setEx = (i, ex, nm) => { const x = JSON.parse(JSON.stringify(d)); x.steps[i].ex = ex; x.steps[i].name = nm || ''; commit(x) }
  const delStep = i => { if (!confirm('Retirer cet exercice de la séance ?')) return; const x = JSON.parse(JSON.stringify(d)); x.steps.splice(i, 1); commit(x); setOpen(null) }
  const addStep = (ex, nm) => {
    const x = JSON.parse(JSON.stringify(d)), g = Math.max(-1, ...x.steps.map(z => z.g ?? -1)) + 1
    x.steps.push({ s: null, e: null, done: null, rest: 0, w: 'A', note: '', name: nm || '', g, set: 1, of: 1, ex, target: {}, tempo: '' })
    commit(x); setAdding(false); setOpen(x.steps.length - 1)
  }
  async function del() { if (!confirm('Supprimer définitivement cette séance ?')) return; try { await deleteSession(api, s); await reload(['sessions']); location.hash = '#/plan/historique' } catch (e) { alert('Suppression impossible : ' + e.message) } }
  return <>
    <div className="stats"><Stat k="Étapes réalisées" v={`${sum.done}/${sum.n}`} /><Stat k="Objectifs atteints" v={pct(sum.achievement)} tone={sum.achievement >= 1 ? 'good' : 'bad'} /><Stat k="Temps de travail" v={fmt(sum.work)} d={sum.rest ? 'récup ' + fmt(sum.rest) : ''} /></div>
    {mySlot && <div className="glass card" style={{ marginBottom: 10 }}>
      <div className="small" style={{ fontWeight: 600 }}>Mon effort ressenti sur la séance</div>
      <div className="row-gap small" style={{ marginTop: 6 }}><input type="range" min="1" max="10" value={allRpe} onChange={e => setAllRpe(+e.target.value)} style={{ flex: 1 }} aria-label="Mon effort ressenti sur la séance" /><b className="num">{allRpe}/10</b></div>
      <div className="tiny muted" style={{ margin: '2px 0 6px' }}>{(() => { const a = steps.map(x => rpeOf(x.done, partner.slot)).filter(v => v != null); return partner.name + (a.length ? ' : ' + (Math.round(a.reduce((p, q) => p + q, 0) / a.length * 10) / 10) + '/10 en moyenne' : ' n’a pas encore noté son ressenti') })()} · chacun note le sien, sans effacer celui de l’autre.</div>
      <button className="btn tinted small block" onClick={() => { const y = JSON.parse(JSON.stringify(d)); y.steps.forEach(x => { if (x.done || x.e != null) x.done = withRpe(x.done || {}, mySlot, allRpe) }); commit(y) }}>Appliquer à tous les exercices réalisés</button>
      <button className="btn glass small block" style={{ marginTop: 8 }} onClick={() => { setPerEx(perEx ? null : Object.fromEntries(steps.map((x, i) => [i, rpeOf(x.done, mySlot) ?? allRpe]))) }}>{perEx ? 'Fermer' : 'Noter exercice par exercice'}</button>
      {perEx && <div style={{ marginTop: 8 }}>
        {steps.map((x, i) => (x.done || x.e != null) && <div key={i} style={{ padding: '6px 0', borderTop: '.5px solid var(--sep)' }}>
          <div className="row-gap small" style={{ flexWrap: 'nowrap' }}><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stepLabel(x)}</span>
            <span className="tiny muted">{partner.name.split(' ')[0]} {rpeOf(x.done, partner.slot) ?? '—'}</span><b className="num" style={{ width: 38, textAlign: 'right' }}>{perEx[i]}/10</b></div>
          <input type="range" min="1" max="10" value={perEx[i]} onChange={e => setPerEx({ ...perEx, [i]: +e.target.value })} aria-label={'Mon ressenti : ' + stepLabel(x)} />
        </div>)}
        <button className="btn small block" style={{ marginTop: 6 }} onClick={() => { const y = JSON.parse(JSON.stringify(d)); y.steps.forEach((x, i) => { if ((x.done || x.e != null) && perEx[i] != null) x.done = withRpe(x.done || {}, mySlot, perEx[i]) }); commit(y); setPerEx(null) }}>Enregistrer mes ressentis</button>
      </div>}
    </div>}
    <List>{steps.map((x, i) => { const dn = doneOf(x), a = achievement(x), pc = paceOf(x); return <React.Fragment key={i}>
      <Row title={stepLabel(x)} sub={`Objectif ${fmtTarget(x.target)} · réalisé ${fmtTarget(dn)}${dn.dplus ? ' · D+ ' + dn.dplus + ' m' : ''}${pc ? ' · ' + (pc.rate ? pc.v.toFixed(1).replace('.', ',') : fmt(pc.v)) + ' ' + pc.u : ''}${pc && pc.flat ? ' (équivalent plat ' + fmt(pc.flat) + '/km)' : ''}${mySlot ? ['A', 'B'].map(w => rpeOf(x.done, w) != null ? ' · ' + who(w).split(' ')[0] + ' ' + rpeOf(x.done, w) + '/10' : '').join('') : dn.rpe ? ' · effort ' + dn.rpe + '/10' : ''}${relSum(x, who)}`}
        value={<span className={a == null ? 'faint' : a >= 1 ? 'good' : a < 0.9 ? 'bad' : 'even'}>{pct(a)}</span>} onClick={() => setOpen(open === i ? null : i)} />
      {open === i && <div className="row stack" style={{ background: 'var(--fill)' }}>
        <div className="row-gap" style={{ marginBottom: 8, flexWrap: 'nowrap' }}><span className="tiny muted">Exercice</span><ExSelect value={x.ex} name={x.name} onChange={(ex, nm) => setEx(i, ex, nm)} />
          <button type="button" className="icon-btn" style={{ width: 34, height: 34, color: 'var(--bad)' }} aria-label="Retirer cet exercice" onClick={() => delStep(i)}><Icon name="trash" size={17} /></button></div>
        {hasB(s) && x.w === 'AB' && <StepRelays key={i + ':' + (x.relays || []).length + ':' + x.ex} x={x} who={who} onChange={L => { const y = JSON.parse(JSON.stringify(d)); y.steps[i].relays = L; commit(y) }} />}
        <DoneForm key={x.ex} st={x} withTime slot={mySlot} partner={partner} onSave={v => { setDone(i, v); setOpen(null) }} />
      </div>}
    </React.Fragment> })}</List>
    <button className="btn glass block" style={{ marginTop: 10 }} onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Ajouter un exercice réalisé</button>
    {adding && createPortal(<ExSheet value={null} onClose={() => setAdding(false)} onPick={addStep} />, document.body)}
    <p className="foot">Touchez un exercice pour corriger ce qui a été fait : changer l’exercice, le temps, la distance, les répétitions, la charge (bouton « + Charge » s’il manque), ou le retirer.</p>
    <List><div className="row stack"><span className="small muted">Note</span><textarea defaultValue={d.note || ''} onBlur={e => commit({ ...d, note: e.target.value })} /></div></List>
    {!keeperOnly && <button className="btn plain block" style={{ color: 'var(--bad)', marginTop: 10 }} onClick={del}>Supprimer la séance</button>}
  </>
}

// ---------------------------------------------------------------- analyse (cardio + progression + dépense)
/** FC par étape pour un athlète */
export function hrBySteps(s, row) {
  const S = series(row); if (!S) return {}
  const out = {}; (s.data.steps || []).forEach((x, i) => { if (x.s != null && x.e != null && x.e > x.s) { const h = hrStat(S, x.s / 1000, x.e / 1000); if (h) out[i] = h } })
  return out
}
export function CustomStats({ s, who }) {
  const { profile, teams } = useApp()
  const rows = useLoad(() => api.hr.list(s.id), [s.id])
  const sum = customSummary(s), steps = sum.steps, d = s.data
  const [zoom, setZoom] = useState(false)
  const slots = hasB(s) ? ['A', 'B'] : ['A']
  const prof = w => { const id = s.athletes[w]; if (id === profile.id) return profile; for (const t of teams) { const m = t.members.find(x => x.user_id === id); if (m) return m.profile } return null }
  const get = w => (rows.data || []).find(r => r.user_id === s.athletes[w])
  const meSlot = s.athletes.A === profile.id ? 'A' : s.athletes.B === profile.id ? 'B' : 'A'
  const by = get(meSlot) ? hrBySteps(s, get(meSlot)) : {}
  const zones = zonesOf(prof(meSlot))
  const prog = progression(s, by, zones)
  const S = get(meSlot) ? series(get(meSlot)) : null
  const end = customEnd(d) / 1000
  const all = S ? hrStat(S, 0, end) : null
  // Séance à deux avec relais : ma part de chaque exercice et ma FC pendant mes relais
  const relDuo = hasB(s) && steps.some(x => x.relays && x.relays.length)
  const relHR = (x, w) => { const L = (x.relays || []).filter(r => r.w === w && r.s != null && r.e != null).map(r => hrStat(S, r.s / 1000, r.e / 1000)).filter(Boolean); if (!L.length) return null; return { avg: L.reduce((a, h) => a + h.avg, 0) / L.length, max: Math.max(...L.map(h => h.max)) } }
  const myShare = relDuo ? (() => { const L = steps.map(x => shareOf(x, meSlot)).filter(Boolean); return L.length ? L.reduce((a, z) => a + z.pct, 0) / L.length : null })() : null
  const kcal = all ? kcalFromHR(all.avg, end / 60, prof(meSlot)) : d.avgHR ? kcalFromHR(d.avgHR, end / 60, prof(meSlot)) : kcalFromMET(steps.filter(x => x.w === meSlot || x.w === 'AB'), prof(meSlot))
  const z = [0, 0, 0, 0, 0]; let n = 0
  if (S) for (let t = 0; t <= end; t++) { const v = hrAt(S, t); if (v != null) { z[zoneOf(zones, v) - 1]++; n++ } }
  const bands = steps.filter(x => x.s != null && x.e != null).map(x => ({ a: x.s / 1000, b: x.e / 1000, color: hasB(s) ? COLORS[x.w === 'B' ? 'B' : 'A'] : '#5e5ce6' }))
  const ser = slots.map(w => { const R = series(get(w)); return R && { color: COLORS[w], pts: R.t.map((x, k) => [x, R.b[k]]).filter(([x]) => x >= -60 && x <= end + 60) } }).filter(Boolean)
  if (!sum.done) return <div className="glass card"><Empty icon="chart">L’analyse apparaît après la première étape réalisée.</Empty></div>
  return <>
    <div className="stats">
      <Stat k="Objectifs atteints" v={pct(sum.achievement)} d={`${sum.done}/${sum.n} étapes`} tone={sum.achievement >= 1 ? 'good' : sum.achievement < 0.9 ? 'bad' : 'even'} />
      <Stat k="Durée" v={fmt(sum.total)} d={'travail ' + fmt(sum.work)} />
      {myShare != null && <Stat k="Ma part du travail" v={Math.round(myShare * 100) + ' %'} d={'moyenne des exercices en relais'} />}
      <Stat k="Dépense estimée" v={kcal ? kcal + ' kcal' : '—'} d={all ? 'd’après la FC' : 'estimation sans cardio'} />
      <Stat k={all ? 'FC moyenne / max' : 'FC moyenne'} v={all ? Math.round(all.avg) + ' / ' + all.max : d.avgHR ? d.avgHR + ' bpm' : '—'} d={all ? '' : d.avgHR ? 'saisie à la main' : 'importez le cardio (onglet Cardio)'} />
    </div>
    {ser.length > 0 && <div className="glass card"><button type="button" onClick={() => setZoom(true)} aria-label="Agrandir le graphique cardio" style={{ display: 'block', width: '100%', padding: 0, border: 0, background: 'none', cursor: 'zoom-in' }}><LineChart series={ser} bands={bands} height={170} /></button>
      {zoom && <HRZoom ser={slots.map(w => { const R = series(get(w)); return R && { color: COLORS[w], name: who(w), pts: R.t.map((x, k) => [x, R.b[k]]) } }).filter(Boolean)} bands={bands} labelAt={t => stepAt(s, t, who)} segments={(s.data.steps || []).filter(x => x.s != null && x.e != null && x.e > x.s).map(x => ({ label: stepLabel(x), a: x.s / 1000, b: x.e / 1000 }))} onClose={() => setZoom(false)} />}<div className="legend">{slots.map(w => <span key={w}><span className={w === 'A' ? 'dotA' : 'dotB'} />{who(w)}</span>)}<span>bandes = exercices</span></div>
      {n > 0 && <div className="zones" style={{ marginTop: 8 }}>{z.map((v, i) => <i key={i} className={'z' + (i + 1)} style={{ width: (v / n * 100) + '%' }} />)}</div>}</div>}
    <h2 className="sec">Exercice par exercice</h2>
    {relDuo && <p className="foot" style={{ marginTop: -4 }}>« Ma part » : ce que {who(meSlot)} a fait de l’exercice (en mètres, reps ou kcal si les relais ont des quantités, sinon en temps). FC : pendant mes relais.</p>}
    <div className="glass card scroll-x"><table className="tbl"><thead><tr><th>Étape</th>{!relDuo && <th className="r">Objectif</th>}<th className="r">Réalisé</th><th className="r">{relDuo ? 'Ma part' : '% objectif'}</th><th className="r">{relDuo ? 'Ma FC moy/max' : 'FC moy/max'}</th></tr></thead><tbody>
      {steps.map((x, i) => { const dn = doneOf(x), a = achievement(x), sh = relDuo ? shareOf(x, meSlot) : null, h = sh && S ? relHR(x, meSlot) : by[i]; return <tr key={i}><td>{stepLabel(x)}</td>{!relDuo && <td className="r small">{fmtTarget(x.target)}</td>}<td className="r small">{fmtTarget(dn)}</td>
        {relDuo ? <td className="r num small">{sh ? <><b>{Math.round(sh.pct * 100)} %</b>{sh.amt != null ? ' · ' + Math.round(sh.amt * 10) / 10 + (sh.u === 'm' ? ' m' : ' ' + sh.u) : ' · ' + fmt(sh.t)}</> : x.w === meSlot ? '100 %' : x.w === 'AB' ? '—' : '0 %'}</td>
          : <td className={'r num ' + (a == null ? 'faint' : a >= 1 ? 'good' : a < 0.9 ? 'bad' : 'even')}>{pct(a)}</td>}
        <td className="r num">{h ? Math.round(h.avg) + ' / ' + h.max : '—'}</td></tr> })}
    </tbody></table></div>
    {steps.some(x => x.relays && x.relays.length) && <>
      <h2 className="sec">Relais</h2>
      <p className="foot" style={{ marginTop: -4 }}>Touchez un exercice pour le détail de chaque relais : qui travaillait, combien de temps, et sa fréquence cardiaque (moyenne / max) pendant le relais{slots.some(w => !get(w)) ? ' (importez le cardio de chacun dans l’onglet Cardio)' : ''}.</p>
      {steps.map((x, i) => !(x.relays && x.relays.length) ? null : (() => {
        const o2 = relaySplit(x), S2 = { A: series(get('A')), B: series(get('B')) }
        const G = { display: 'grid', gridTemplateColumns: '18px minmax(0,1fr) 54px 48px 64px', gap: '0 6px', alignItems: 'center', fontSize: 13, padding: '5px 0', borderTop: '.5px solid var(--sep)' }
        return <details className="glass card fold" key={i}>
          <summary><span style={{ flex: 1, minWidth: 0 }}><b className="small">{stepLabel(x)}</b>
            <span className="small muted" style={{ display: 'block', marginTop: 2 }}>{['A', 'B'].filter(w => o2[w].n).map(w => <span key={w} style={{ marginRight: 10, whiteSpace: 'nowrap' }}><span className={w === 'A' ? 'dotA' : 'dotB'} />{who(w).split(' ')[0]} {o2[w].n}× {fmt(o2[w].t)}</span>)}</span></span>
            <Icon name="chev" size={16} stroke={2.4} className="chev fold-chev" /></summary>
          <div style={{ ...G, borderTop: 0, marginTop: 6, color: 'var(--ink-2)', fontSize: 11.5 }}><span>#</span><span>Qui</span><span style={{ textAlign: 'right' }}>Qté</span><span style={{ textAlign: 'right' }}>Durée</span><span style={{ textAlign: 'right' }}>FC moy/max</span></div>
          {x.relays.map((r, k) => { const h = r.s != null && r.e != null && S2[r.w] ? hrStat(S2[r.w], r.s / 1000, r.e / 1000) : null; return <div key={k} style={G}>
            <span className="num muted">{k + 1}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className={r.w === 'A' ? 'dotA' : 'dotB'} />{who(r.w).split(' ')[0]}</span>
            <span className="num" style={{ textAlign: 'right' }}>{r.q != null ? r.q + uTxt(r.u || relayUnit(x)) : '—'}</span><span className="num" style={{ textAlign: 'right' }}>{r.s != null && r.e != null ? (r.est ? '≈' : '') + fmt((r.e - r.s) / 1000) : '—'}</span>
            <span className="num" style={{ textAlign: 'right' }}>{h ? Math.round(h.avg) + ' / ' + h.max : '—'}</span></div> })}
        </details> })())}
    </>}
    <EffortCard s={s} />
    <h2 className="sec">Objectifs proposés pour la prochaine fois</h2>
    <List>{prog.map((p, i) => <div className="row stack" key={i}><div className="row-gap"><b>{p.label}</b><span className="spacer" /><span className={'badge ' + (p.achievement >= 1 ? 'good' : p.achievement < 0.9 ? 'bad' : '')}>{pct(p.achievement)}</span></div>
      <span className="small">{fmtTarget(p.target)} → <b>{fmtTarget(p.next)}</b></span><span className="small muted">{p.why}{p.e1rm ? ` · 1RM estimé ${Math.round(p.e1rm)} kg` : ''}{p.hmax ? ` · FC max ${p.hmax}` : ''}</span></div>)}</List>
    <StretchSuggest s={s} />
    <p className="foot">Les ateliers Hyrox et la course réalisés ici alimentent aussi vos temps prédits (comptés à 70 %, car effectués « à frais », hors enchaînement), le programme et la dépense du jour dans le coach nutrition.</p>
  </>
}

/** Éditeur d'épreuves d'une course personnalisée (mêmes blocs que les séances) : 10 km, 20 km, enchaînements… */
export function FormatEditor({ blocks, onChange }) {
  const B = blocks || [], set = L => onChange(L)
  const upd = (i, x) => set(B.map((b, k) => k === i ? x : b))
  const move = (i, d) => { const c = [...B]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); set(c) }
  return <List>
    {B.map((b, i) => isGroup(b)
      ? <GroupEditor key={i} b={b} i={i} n={B.length} duo={false} names={{}} zones={[]} onChange={x => upd(i, x)} onMove={d => move(i, d)} onDel={() => set(B.filter((_, k) => k !== i))} />
      : <BlockEditor key={i} b={b} i={i} n={B.length} duo={false} names={{}} zones={[]} onChange={x => upd(i, x)} onMove={d => move(i, d)} onDel={() => set(B.filter((_, k) => k !== i))} />)}
    <Row icon="plus" color="#30d158" title="Ajouter une épreuve" sub="Course, atelier, portés, nage…" onClick={() => set([...B, { ...newBlock(B.length ? B[B.length - 1].ex : 'run'), sets: 1, rest: 0 }])} />
  </List>
}

/** Bouton « ? » : consignes de technique de l'exercice en cours, et une recherche de vidéo */
export function TechButton({ ex, label }) {
  const [open, setOpen] = useState(false), T = techOf(ex)
  if (!T) return null
  return <>
    <button className="icon-btn" aria-label={'Technique : ' + label} onClick={() => setOpen(true)} style={{ width: 28, height: 28, marginLeft: 8, verticalAlign: 'middle', fontSize: 14, fontWeight: 800 }}>?</button>
    {open && <Sheet title={label} onClose={() => setOpen(false)}>
      <List>{T.map((t, i) => <div className="row" key={i} style={{ gap: 10 }}><b className="num" style={{ width: 20, color: 'var(--accent)' }}>{i + 1}</b><span className="label"><span className="t" style={{ whiteSpace: 'normal' }}>{t}</span></span></div>)}</List>
      <a className="btn glass block" style={{ marginTop: 12 }} href={videoUrl(label)} target="_blank" rel="noreferrer">Voir des vidéos de technique</a>
    </Sheet>}
  </>
}
/** Moi › Bibliothèque des mouvements */
export function TechniquePage() {
  const [q, setQ] = useState(''), L = Object.keys(TECH_LIST()).filter(k => EX[k]).map(k => ({ k, label: exLabel({ ex: k }) })).filter(x => !q || x.label.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.label.localeCompare(b.label))
  return <Page back="#/moi" title="Mouvements" subtitle="Les consignes clés de chaque exercice">
    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" style={{ width: '100%', boxSizing: 'border-box', background: 'var(--fill)', border: 0, borderRadius: 10, padding: '10px 12px', font: 'inherit', color: 'var(--ink)', marginBottom: 10 }} />
    <List>{L.map(x => <div className="row" key={x.k}><span className="label"><span className="t">{x.label}</span><span className="s" style={{ whiteSpace: 'normal' }}>{techOf(x.k)[0]}</span></span><TechButton ex={x.k} label={x.label} /></div>)}</List>
  </Page>
}
