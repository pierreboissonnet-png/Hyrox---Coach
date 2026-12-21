// Version 2 : défis entre amis et mode coach.
import React, { useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Field, Empty, Icon, Sheet, useToast, useLoad } from '../ui.jsx'
import { frDate, todayISO } from '../lib/hyrox.js'
import { LIB } from '../lib/library.js'
import { emptyCustom, isCustom, isPlanned, customSummary } from '../lib/custom.js'
import { Avatar } from './Social.jsx'
import { RACE_TYPE } from './common.js'

const endOfMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10) }
const KINDS = [['reps', 'Répétitions'], ['km', 'Kilomètres'], ['seances', 'Séances (comptées seules)'], ['libre', 'Libre']]
const IDEAS = [
  { title: '1 000 wall balls ce mois-ci', kind: 'reps', unit: 'wall balls', target: 1000 },
  { title: '100 km de course ce mois-ci', kind: 'km', unit: 'km', target: 100 },
  { title: '12 séances ce mois-ci', kind: 'seances', unit: 'séances', target: 12 },
  { title: '500 burpees ce mois-ci', kind: 'reps', unit: 'burpees', target: 500 },
]
const isMissing = e => e && /function|relation|schema|does not exist/i.test(String(e.message))

/** Social › Défis : liste, création, rejoindre avec un code */
export function ChallengesBlock() {
  const toast = useToast()
  const L = useLoad(() => api.challenges.list(), [])
  const [sheet, setSheet] = useState(null), [code, setCode] = useState('')
  if (isMissing(L.error)) return <div className="glass card small muted">Les défis arrivent avec la mise à jour du serveur (script <b>v2.sql</b>).</div>
  const today = todayISO(), cur = (L.data || []).filter(c => c.ends >= today), old = (L.data || []).filter(c => c.ends < today)
  async function join() { try { const id = await api.challenges.join(code); setCode(''); toast('Défi rejoint'); location.hash = '#/social/defi/' + id } catch (e) { toast(e.message) } }
  return <>
    {cur.length ? <List>{cur.map(c => <Row key={c.id} icon="flag" color="#ff9f0a" title={c.title} sub={'jusqu’au ' + frDate(c.ends) + (c.target ? ' · objectif ' + c.target + ' ' + c.unit : '')} href={'#/social/defi/' + c.id} />)}</List>
      : <div className="glass card small muted">Pas de défi en cours. Lancez-en un et invitez vos amis.</div>}
    <button className="btn block" style={{ marginTop: 8 }} onClick={() => setSheet('new')}><Icon name="plus" size={16} />Nouveau défi</button>
    <div className="glass card" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Code d’un défi reçu" aria-label="Code d’un défi" style={{ flex: 1, minWidth: 0, background: 'var(--fill)', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(120,120,128,.25)', fontSize: 16, color: 'var(--ink)' }} />
      <button className="btn glass" disabled={!code.trim()} onClick={join}>Rejoindre</button>
    </div>
    {old.length > 0 && <p className="foot">{old.length} défi(s) terminé(s) : <a href={'#/social/defi/' + old[0].id}>voir le dernier</a></p>}
    {sheet === 'new' && <NewChallenge onClose={id => { setSheet(null); L.reload(); if (id) location.hash = '#/social/defi/' + id }} />}
  </>
}

function NewChallenge({ onClose }) {
  const toast = useToast()
  const [f, setF] = useState({ ...IDEAS[0], starts: todayISO(), ends: endOfMonth() })
  async function go() {
    try { const id = await api.challenges.create({ ...f, target: f.target ? +f.target : null }); toast('Défi créé : invitez vos amis'); onClose(id) } catch (e) { toast(e.message) }
  }
  return <Sheet title="Nouveau défi" onClose={() => onClose(null)} actions={<button className="btn plain" onClick={go}>Créer</button>}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>{IDEAS.map(x => <button key={x.title} className={'btn small ' + (f.title === x.title ? '' : 'glass')} onClick={() => setF({ ...f, ...x })}>{x.title}</button>)}</div>
    <List>
      <Field label="Titre"><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="Type"><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Objectif"><input inputMode="numeric" value={f.target || ''} onChange={e => setF({ ...f, target: e.target.value })} placeholder="—" /></Field>
      <Field label="Unité"><input value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} placeholder="wall balls" /></Field>
      <Field label="Début"><input type="date" value={f.starts} onChange={e => setF({ ...f, starts: e.target.value })} /></Field>
      <Field label="Fin"><input type="date" value={f.ends} onChange={e => setF({ ...f, ends: e.target.value })} /></Field>
    </List>
    <p className="foot">« Séances » se compte tout seul à partir de vos séances ; pour les autres, chacun ajoute ses répétitions ou ses km.</p>
    <button className="btn block" onClick={go}>Créer le défi</button>
  </Sheet>
}

/** Social › Défi : classement, ajout de sa progression, invitation d'amis */
export function ChallengePage({ id }) {
  const { profile } = useApp(), toast = useToast()
  const L = useLoad(() => api.challenges.list(), [])
  const B = useLoad(() => api.challenges.board(id), [id])
  const F = useLoad(() => api.friends.list().catch(() => []), [])
  const [amt, setAmt] = useState(''), [inv, setInv] = useState(false)
  const c = (L.data || []).find(x => x.id === id)
  if (!c) return <Page back="#/social" title="Défi">{L.loading ? <p className="muted">Chargement…</p> : <Empty icon="flag">Défi introuvable.</Empty>}</Page>
  const rows = B.data || [], max = Math.max(1, c.target || 0, ...rows.map(r => +r.total || 0)), live = c.ends >= todayISO()
  async function add() { const a = parseFloat(String(amt).replace(',', '.')); if (!a) return; try { await api.challenges.log(c.id, profile.id, a); setAmt(''); B.reload(); toast('+' + a + ' ' + c.unit) } catch (e) { toast(e.message) } }
  async function share() { const t = `Rejoins mon défi « ${c.title} » sur Hyrox Coach : Social › Défis › code ${c.code}\n${location.origin}`; try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Invitation copiée') } } catch {} }
  async function invite(f) { try { await api.challenges.invite(c.id, f.id); toast(f.display_name + ' ajouté au défi'); B.reload() } catch (e) { toast(e.message) } }
  async function leave() { if (!confirm('Quitter ce défi ?')) return; await api.challenges.leave(c.id, profile.id); location.hash = '#/social' }
  const inIds = rows.map(r => r.user_id)
  return <Page back="#/social" title={c.title} subtitle={frDate(c.starts) + ' → ' + frDate(c.ends) + (c.target ? ' · objectif ' + c.target + ' ' + c.unit : '') + ' · code ' + c.code}>
    <List>{rows.map((r, i) => <div className="row" key={r.user_id} style={{ gap: 10 }}>
      <b className="num" style={{ width: 20, textAlign: 'center', color: i === 0 ? '#ff9f0a' : undefined }}>{i + 1}</b><Avatar name={r.display_name} size={32} />
      <span className="label"><span className="t">{r.display_name}{r.user_id === profile.id ? ' (moi)' : ''}</span>
        <span style={{ display: 'block', height: 6, borderRadius: 3, background: 'var(--fill)', marginTop: 6, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: Math.min(100, (+r.total || 0) / max * 100) + '%', background: '#ff9f0a' }} /></span></span>
      <span className="num small" style={{ fontWeight: 700 }}>{Math.round((+r.total || 0) * 10) / 10}</span>
    </div>)}</List>
    {live && c.kind !== 'seances' && <div className="glass card" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} placeholder={'Ajouter des ' + (c.unit || 'unités')} aria-label="Quantité à ajouter" style={{ flex: 1, minWidth: 0, background: 'var(--fill)', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(120,120,128,.25)', fontSize: 16, color: 'var(--ink)' }} />
      <button className="btn" disabled={!amt} onClick={add}>Ajouter</button></div>}
    {c.kind === 'seances' && <p className="foot">Vos séances (commencées ou saisies) entre le {frDate(c.starts)} et le {frDate(c.ends)} sont comptées automatiquement.</p>}
    <div className="row-gap"><button className="btn glass" style={{ flex: 1 }} onClick={() => setInv(!inv)}>Inviter des amis</button><button className="btn glass" style={{ flex: 1 }} onClick={share}>Partager le code</button></div>
    {inv && <List>{(F.data || []).filter(f => !inIds.includes(f.id)).map(f => <Row key={f.id} title={f.display_name} sub="Ajouter au défi" onClick={() => invite(f)} />)}{!(F.data || []).filter(f => !inIds.includes(f.id)).length && <div className="row small muted">Tous vos amis participent déjà (ou ajoutez des amis dans Social).</div>}</List>}
    <button className="btn plain block" style={{ marginTop: 10, color: 'var(--bad)' }} onClick={leave}>Quitter le défi</button>
  </Page>
}

/** Social › Coach : mon coach (j'autorise) et mes athlètes (je coache) */
export function CoachBlock() {
  const { profile } = useApp(), toast = useToast()
  const L = useLoad(() => api.coaching.list(), [])
  const [code, setCode] = useState('')
  if (isMissing(L.error)) return <div className="glass card small muted">Le mode coach arrive avec la mise à jour du serveur (script <b>v2.sql</b>).</div>
  const coaches = (L.data || []).filter(x => x.role === 'coach'), athletes = (L.data || []).filter(x => x.role === 'athlete')
  async function set() { try { const n = await api.coaching.setCoach(code); setCode(''); toast(n + ' est maintenant votre coach'); L.reload() } catch (e) { toast(e.message) } }
  async function rm(x) { if (!confirm('Retirer l’accès de ' + x.display_name + ' ?')) return; await api.coaching.remove(x.role === 'coach' ? x.id : profile.id, x.role === 'coach' ? profile.id : x.id); L.reload() }
  return <>
    {athletes.length > 0 && <List>{athletes.map(a => <Row key={a.id} icon="user" color="#5e5ce6" title={a.display_name} sub="Athlète que je coache : séances, courses, programmer" href={'#/social/athlete/' + a.id} />)}</List>}
    {coaches.length > 0 && <List>{coaches.map(x => <div className="row" key={x.id} style={{ gap: 10 }}><Avatar name={x.display_name} size={32} /><span className="label"><span className="t">{x.display_name}</span><span className="s">mon coach : voit mes séances et mes courses, peut me programmer des séances</span></span><button className="small muted" onClick={() => rm(x)}>Retirer</button></div>)}</List>}
    <div className="glass card" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Code ami de mon coach" aria-label="Code ami du coach" autoCapitalize="characters" style={{ flex: 1, minWidth: 0, background: 'var(--fill)', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(120,120,128,.25)', fontSize: 16, color: 'var(--ink)' }} />
      <button className="btn" disabled={!code.trim()} onClick={set}>Choisir</button>
    </div>
    <p className="foot">Votre coach voit vos séances et vos courses, jamais vos données de santé. Vous coachez quelqu’un ? Donnez-lui votre code ami : il apparaîtra ici.</p>
  </>
}

/** Fiche d'un athlète pour son coach : courses, séances récentes, programmer une séance */
export function AthletePage({ id }) {
  const toast = useToast()
  const L = useLoad(() => api.coaching.list(), [])
  const S = useLoad(() => api.coaching.sessions(id), [id])
  const R = useLoad(() => api.coaching.races(id), [id])
  const [tpl, setTpl] = useState('test-niveau'), [date, setDate] = useState(todayISO()), [busy, setBusy] = useState(false)
  const a = (L.data || []).find(x => x.id === id && x.role === 'athlete')
  const libs = Object.entries(LIB || {})
  async function plan() {
    const t = LIB[tpl]; if (!t) return
    setBusy(true)
    try { await api.coaching.plan(id, t.name, date, emptyCustom(t.blocks, t.name)); toast('Séance programmée le ' + frDate(date)); S.reload() } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const up = (R.data || []).filter(r => r.race_date >= todayISO())
  return <Page back="#/social" title={a ? a.display_name : 'Athlète'} subtitle="Vue coach : séances et courses (pas de données de santé)">
    <Sec title="Prochaines courses">{up.length ? <List>{up.map(r => <Row key={r.id} icon="flag" color="#ff375f" title={r.name} sub={frDate(r.race_date) + ' · ' + RACE_TYPE(r)} />)}</List> : <div className="glass card small muted">Aucune course prévue.</div>}</Sec>
    <Sec title="Programmer une séance">
      <List>
        <Field label="Séance"><select value={tpl} onChange={e => setTpl(e.target.value)}>{libs.map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</select></Field>
        <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      </List>
      <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={plan}>Ajouter à son programme</button>
      <p className="foot">La séance apparaît dans ses séances prévues ; il la lance depuis son accueil.</p>
    </Sec>
    <Sec title="Séances récentes">{(S.data || []).length ? <List>{S.data.slice(0, 20).map(s => { const c = isCustom(s) ? customSummary(s) : null
      return <Row key={s.id} icon={isPlanned(s) ? 'cal' : 'timer'} color={isPlanned(s) ? '#8e8e93' : '#0a84ff'} title={s.name} sub={frDate(s.session_date) + (isPlanned(s) ? ' · prévue' : c ? ' · ' + c.done + '/' + c.n + ' étapes' : '')} /> })}</List> : <div className="glass card small muted">{S.loading ? 'Chargement…' : 'Pas encore de séance.'}</div>}</Sec>
  </Page>
}
