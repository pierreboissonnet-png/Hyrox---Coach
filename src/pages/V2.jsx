// Version 2 : générateur de séance de groupe et ton du coach.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Icon, useToast, useLoad, Switch } from '../ui.jsx'
import { fmt, todayISO } from '../lib/hyrox.js'
import { EQUIP, GOALS, LEVELS, MOODS, FORMATS_GEN } from '../lib/generator.js'
import { coachGenerate, rememberFormat, recentFormats } from '../lib/coachgen.js'
import { upcoming } from './common.js'
import { TONES, toneOf, say, canSpeak, gapLine } from '../lib/tone.js'
import { Avatar } from './Social.jsx'
import { voiceOn } from './Beeps.jsx'
import { emptyCustom } from '../lib/custom.js'
import { saveGameCfg } from '../lib/games.js'
import { activeMembers } from './common.js'

const chip = (on) => ({ fontSize: 13, fontWeight: 600, padding: '7px 11px', borderRadius: 99, border: 0, cursor: 'pointer', background: on ? 'var(--accent)' : 'var(--fill)', color: on ? '#fff' : 'inherit', minHeight: 34 })

/** + › Générer une séance : nombre de personnes, durée, objectif, matériel → séance personnalisée prête à lancer */
export function GeneratorPage() {
  const { profile, reload, teams, races } = useApp(), toast = useToast()
  // Séance de groupe : ouverte depuis une équipe (#/seance/generer?equipe=…), programmée pour chaque membre
  const team = (() => { const id = new URLSearchParams(location.hash.split('?')[1] || '').get('equipe'); return id ? (teams || []).find(t => t.id === id) : null })()
  const [date, setDate] = useState(todayISO()), [busy, setBusy] = useState(false)
  const friends = useLoad(() => api.friends ? api.friends.list().catch(() => []) : [], [])
  const [sel, setSel] = useState([])           // amis choisis (id)
  const [guests, setGuests] = useState([])     // invités : niveaux
  const [myLevel, setMyLevel] = useState('moy')
  const [minutes, setMinutes] = useState(45), [goal, setGoal] = useState('simu')
  const [equip, setEquip] = useState(['ski', 'row', 'wb', 'kb'])
  const [seed, setSeed] = useState(0), [out, setOut] = useState(null), [mood, setMood] = useState([]), [text, setText] = useState(''), [thinking, setThinking] = useState(false)
  const F = friends.data || []
  const people = team ? [{ name: profile.display_name || 'Moi', level: myLevel, sex: profile.sex }, ...activeMembers(team).filter(m => m.user_id !== profile.id).map(m => ({ name: m.profile.display_name, level: 'moy', sex: m.profile.sex }))]
    : [{ name: profile.display_name || 'Moi', level: myLevel, sex: profile.sex }, ...F.filter(f => sel.includes(f.id)).map(f => ({ name: f.display_name, level: 'moy' })), ...guests.map((lv, i) => ({ name: 'Invité ' + (i + 1), level: lv }))]
  const n = people.length
  const setN = k => { if (k < 1 || k > 8) return; if (k > n) setGuests(g => [...g, 'moy']); else if (guests.length) setGuests(g => g.slice(0, -1)); else if (sel.length) setSel(s => s.slice(0, -1)) }
  const next = upcoming(races || [])[0]
  // Le coach (Apple Intelligence sinon catalogue) choisit le format ; « Tout autre chose » écarte aussi le format affiché
  async function gen(s, other) {
    setThinking(true)
    try {
      const avoid = [...new Set([...(other && out ? [out.id] : []), ...recentFormats()])]
      setOut(await coachGenerate({ people, minutes, goal, equip, seed: s, mood, text, avoid, race: next ? next.name + ' dans ' + Math.max(0, Math.round((Date.parse(next.race_date) - Date.now()) / 864e5)) + ' jours' : '' }, toneOf(profile)))
    } finally { setThinking(false) }
  }
  function launch() {
    rememberFormat(out.id)
    localStorage.setItem('hx-prefill', JSON.stringify({ blocks: out.blocks, title: out.title.split(' · ')[0] }))
    location.hash = '#/seance/specifique'
  }
  async function sendTeam() {
    setBusy(true); rememberFormat(out.id)
    try { const n = await api.teams.planSession(team.id, out.title.split(' · ')[0], date, emptyCustom(out.blocks, out.title.split(' · ')[0])); await reload(['sessions']); toast('Séance programmée le ' + date.split('-').reverse().join('/') + ' pour ' + n + ' membre' + (n > 1 ? 's' : '')); location.hash = '#/equipe/' + team.id }
    catch (e) { toast(/team_plan_session|function/i.test(e.message) ? 'Mise à jour du serveur nécessaire (script v2-1-equipes.sql)' : e.message) } finally { setBusy(false) }
  }
  async function keep() {
    rememberFormat(out.id)
    try { await api.journal.add({ kind: 'workout', day: todayISO(), data: { name: out.title, blocks: out.blocks } }); toast('Gardée dans la bibliothèque (Mes modèles)') } catch (e) { toast(e.message) }
  }
  return <Page back={team ? '#/equipe/' + team.id : '#/'} title={team ? 'Séance de groupe' : 'Générer une séance'} subtitle={team ? team.name + ' · ' + n + ' membres : chacun la retrouve dans son plan et la suit sur sa montre' : 'Seul ou à plusieurs : une séance sur mesure, avec des cibles pour chacun'}>
    {team ? <Sec title="Quand ?"><div className="glass card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flex: 1 }} className="small">Date de la séance</span><input type="date" value={date} min={todayISO()} onChange={e => setDate(e.target.value)} style={{ background: 'var(--fill)', border: 0, borderRadius: 8, padding: '6px 8px', font: 'inherit', color: 'var(--ink)' }} />
    </div></Sec> : <Sec title="Combien êtes-vous ?">
      <div className="glass card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, fontWeight: 700 }}>{n} {n > 1 ? 'personnes' : 'personne'}</span>
          <button className="btn glass" aria-label="Une personne de moins" onClick={() => setN(n - 1)} disabled={n <= 1}>−</button>
          <button className="btn" aria-label="Une personne de plus" onClick={() => setN(n + 1)} disabled={n >= 8}>+</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span style={chip(true)}>{profile.display_name} · moi</span>
          {F.map(f => <button key={f.id} style={chip(sel.includes(f.id))} aria-pressed={sel.includes(f.id)} onClick={() => setSel(s => s.includes(f.id) ? s.filter(x => x !== f.id) : [...s, f.id])}>{f.display_name}</button>)}
          {guests.map((lv, i) => <button key={i} style={{ ...chip(false), border: '1px dashed rgba(120,120,128,.5)' }} onClick={() => setGuests(g => g.map((x, k) => k === i ? LEVELS[(LEVELS.findIndex(l => l[0] === x) + 1) % 3][0] : x))}>Invité {i + 1} · {LEVELS.find(l => l[0] === lv)[1].toLowerCase()}</button>)}
        </div>
        <div className="tiny muted">Vos amis (onglet Social) apparaissent ici. Touchez un invité pour changer son niveau.</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><span className="small">Mon niveau :</span>{LEVELS.map(([k, l]) => <button key={k} style={chip(myLevel === k)} onClick={() => setMyLevel(k)}>{l}</button>)}</div>
      </div>
    </Sec>}
    <Sec title="Séance">
      <div className="glass card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div><div className="small muted" style={{ marginBottom: 6 }}>Durée</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{[30, 45, 60, 90].map(m => <button key={m} style={chip(minutes === m)} onClick={() => setMinutes(m)}>{m} min</button>)}</div></div>
        <div><div className="small muted" style={{ marginBottom: 6 }}>Objectif</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{GOALS.map(([k, l]) => <button key={k} style={chip(goal === k)} onClick={() => setGoal(k)}>{l}</button>)}</div></div>
        <div><div className="small muted" style={{ marginBottom: 6 }}>Matériel disponible</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{EQUIP.map(([k, l]) => <button key={k} style={chip(equip.includes(k))} aria-pressed={equip.includes(k)} onClick={() => setEquip(e => e.includes(k) ? e.filter(x => x !== k) : [...e, k])}>{equip.includes(k) ? '✓ ' : ''}{l}</button>)}</div></div>
      </div>
    </Sec>
    <Sec title="Envie du jour">
      <div className="glass card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{MOODS.map(([k, l]) => <button key={k} style={chip(mood.includes(k))} aria-pressed={mood.includes(k)} onClick={() => setMood(m => m.includes(k) ? m.filter(x => x !== k) : [...m, k])}>{l}</button>)}</div>
        <label htmlFor="hx-gen-text" className="small muted">Dis-le au coach (douleur, envie, contrainte)</label>
        <textarea id="hx-gen-text" value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="pas de burpees, Marine a mal au genou" style={{ background: 'var(--fill)', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(120,120,128,.25)', fontSize: 16, color: 'var(--ink)', font: 'inherit', resize: 'vertical' }} />
        <div className="tiny muted">Le coach évite les {recentFormats().length ? recentFormats().length + ' derniers formats utilisés (' + recentFormats().map(k => (FORMATS_GEN[k] || {}).label || k).join(', ') + ')' : 'formats déjà utilisés'}.</div>
      </div>
      <button className="btn block" style={{ marginTop: 10 }} disabled={thinking} onClick={() => { const s = Math.floor(Math.random() * 1e6); setSeed(s); gen(s) }}><Icon name="spark" size={18} />{thinking ? 'Le coach réfléchit…' : 'Demander au coach'}</button>
    </Sec>
    {out && <Sec title={out.title}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#5e2bd6', background: '#efe8ff', borderRadius: 99, padding: '5px 10px', marginBottom: 8 }}>✦ {out.src === 'ai' ? 'Coach · Apple Intelligence (sur l’iPhone)' : 'Coach Hyrox · ' + ((FORMATS_GEN[out.id] || {}).label || '')}</div>
      {out.why && <div className="card" style={{ background: '#11151c', color: '#fff', borderRadius: 18, marginTop: 0 }}><b style={{ color: '#ffb340' }}>Pourquoi cette séance ?</b><div className="small" style={{ color: '#e3e7ee', marginTop: 4 }}>{out.why}</div></div>}
      <div className="glass card">
        <div className="small muted">{out.intro}</div>
        {out.steps.map((x, i) => <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}><span style={{ width: 26, height: 26, borderRadius: 13, background: ['#0a84ff', '#e0662a', '#5e5ce6', '#1f9d4d', '#bf5af2'][i % 5], color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13, flex: 'none' }}>{i + 1}</span><span className="small"><b>{x.split(' — ')[0]}</b>{x.includes(' — ') ? <span className="muted"> — {x.split(' — ')[1]}</span> : null}</span></div>)}
        {out.notes.length > 0 && <div className="tiny muted" style={{ marginTop: 8 }}>{out.notes.join(' · ')}</div>}
      </div>
      {out.game && <button className="btn block" style={{ marginTop: 10, background: '#11151c' }} onClick={() => { saveGameCfg({ ...out.game, players: out.targets.map(t => t.name), at: Date.now() }); location.hash = '#/seance/jeu' }}>🃏 Tirer les cartes ici (sans jeu de cartes)</button>}
      <h2 className="sec">Cibles de chacun</h2>
      <List>{out.targets.map(t => <div className="row" key={t.name} style={{ gap: 10 }}><Avatar name={t.name} size={30} /><span className="label"><span className="t">{t.name}</span><span className="s">{(t.lines || []).join(' · ')}</span></span></div>)}</List>
      <p className="foot">{out.targets.some(t => t.posts) ? 'Objectifs à chaque atelier pendant une boucle de course, selon le niveau de chacun. ' : ''}{team ? 'Chaque membre reçoit la séance dans son plan, avec les mêmes étapes, et la lance sur sa montre ou son téléphone. Suivez tout le monde dans l’onglet Direct du groupe.' : 'Un seul téléphone pointe pour le groupe ; chaque montre suit son athlète.'}</p>
      <div className="row-gap"><button className="btn glass" style={{ flex: 1 }} disabled={thinking} onClick={() => { const s = seed + 1; setSeed(s); gen(s, true) }}>↻ Tout autre chose</button><button className="btn glass" style={{ flex: 1 }} onClick={keep}>Garder en modèle</button></div>
      {team ? <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={sendTeam}><Icon name="team" size={18} />{busy ? '…' : 'Programmer pour les ' + n + ' membres'}</button>
        : <button className="btn block" style={{ marginTop: 8 }} onClick={launch}><Icon name="play" size={18} />Préparer et lancer</button>}
    </Sec>}
  </Page>
}

/** Moi › Ton du coach : voix (AirPods) et analyses des séances */
export function CoachTonePage() {
  const { profile, setProfile, settings, setSettings } = useApp(), toast = useToast()
  const cur = toneOf(profile)
  async function set(id) {
    try { setProfile(await api.profiles.update(profile.id, { coach_tone: id })); toast('Ton du coach : ' + TONES.find(t => t.id === id).label) }
    catch (e) { toast(/coach_tone/.test(e.message) ? 'Mise à jour du serveur nécessaire (script v2.sql)' : e.message) }
  }
  return <Page back="#/moi" title="Ton du coach" subtitle="Même situation pour tous : 12 s de retard au tour 2">
    <List>{TONES.map(t => <button key={t.id} className="row" style={{ width: '100%', textAlign: 'left', gap: 10, alignItems: 'flex-start', background: cur === t.id ? 'rgba(255,159,10,.12)' : undefined }} aria-pressed={cur === t.id} onClick={() => set(t.id)}>
      <span style={{ width: 20, height: 20, borderRadius: 10, border: '2px solid ' + (cur === t.id ? '#ff9f0a' : 'rgba(120,120,128,.5)'), background: cur === t.id ? '#ff9f0a' : 'transparent', flex: 'none', marginTop: 2 }} />
      <span className="label"><span className="t">{t.label}</span><span className="s">{t.sample}</span></span>
      {canSpeak() && <span className="small link" onClick={e => { e.stopPropagation(); say(gapLine(t.id, 12, Date.now())) }}>Écouter</span>}
    </button>)}</List>
    <h2 className="sec">Où le coach parle</h2>
    <List>
      <div className="row"><span className="label"><span className="t">Voix pendant les séances</span><span className="s">Étapes, écart au plan, relais : dans les écouteurs (AirPods) ou le haut-parleur du téléphone</span></span><Switch checked={voiceOn(settings)} onChange={v => setSettings({ voice: v })} label="Voix" /></div>
      <div className="row"><span className="label"><span className="t">Analyse des séances</span><span className="s">Le coach rédige son analyse dans ce ton</span></span></div>
    </List>
    <div className="note small" style={{ marginTop: 12 }}>Garde-fous : jamais de remarque sur le physique, le poids, la santé, l’origine ou la vie privée. Douleur signalée, cardio au-delà du maximum ou séance arrêtée : le coach repasse en ton classique.</div>
  </Page>
}
