// Onglet Social (version 2) : mes duos, courses en direct, pointage, amis (code ami) et activité des proches.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { Page, Sec, List, Row, Empty, Icon, useToast, useLoad } from '../ui.jsx'
import { api } from '../lib/api.js'
import { frDate, todayISO } from '../lib/hyrox.js'
import { activeTeams, partnerOf, nameOf, teamSub, kindOf, TEAM_KINDS } from './common.js'
import { LiveNow } from './Fans.jsx'
import { ClaimSheet } from './Sessions.jsx'
import { isPlanned, isQuick } from '../lib/custom.js'
import { ChallengesBlock, CoachBlock } from './V2b.jsx'

const COLORS = ['#e0662a', '#5e5ce6', '#1f9d4d', '#0a84ff', '#bf5af2', '#ff9f0a']
const colorOf = s => COLORS[[...String(s || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
export const Avatar = ({ name, size = 36 }) => <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size / 2, background: colorOf(name), color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, flex: 'none', fontSize: size * .42 }}>{(name || '?').slice(0, 1).toUpperCase()}</span>

/** Partage du code (feuille de partage du téléphone, sinon copie) */
async function shareCode(code, toast) {
  const text = `Ajoute-moi sur Hyrox Coach avec mon code ami : ${code}\n${location.origin}`
  try { if (navigator.share) { await navigator.share({ title: 'Hyrox Coach', text }); return } } catch (e) { if (e && e.name === 'AbortError') return }
  try { await navigator.clipboard.writeText(text); toast('Message copié : collez-le dans une conversation') } catch { toast('Votre code : ' + code) }
}

export function FriendsBlock() {
  const { profile } = useApp(), toast = useToast()
  const code = useLoad(() => api.friends.code(), [])
  const list = useLoad(() => api.friends.list(), [])
  const [v, setV] = useState(''), [busy, setBusy] = useState(false)
  async function add(e) {
    e.preventDefault(); if (!v.trim()) return
    setBusy(true)
    try { const n = await api.friends.add(v); setV(''); toast(n + ' fait partie de vos amis'); list.reload() } catch (err) { toast(err.message) } finally { setBusy(false) }
  }
  async function remove(f) {
    if (!confirm('Retirer ' + f.display_name + ' de vos amis ?' + (f.via === 'duo' ? ' (Il ou elle reviendra si vous refaites un duo ensemble.)' : ''))) return
    try { await api.friends.remove(profile.id, f.id); list.reload(); toast('Ami retiré') } catch (err) { toast(err.message) }
  }
  const setupMissing = (code.error || list.error) && /function|friend|schema/i.test(String((code.error || list.error).message))
  if (setupMissing) return <div className="glass card small muted">Les amis arrivent avec la mise à jour du serveur (script <b>v2.sql</b>).</div>
  const L = list.data || []
  return <>
    <div className="card" style={{ background: '#11151c', color: '#fff', borderRadius: 22, display: 'flex', flexDirection: 'column', gap: 8, marginTop: 0 }}>
      <span className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', color: '#ffb340' }}>MON CODE AMI</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="num" style={{ fontSize: 28, fontWeight: 800, letterSpacing: '.1em', flex: 1 }}>{code.data || '……'}</span>
        <button className="btn" style={{ background: '#ff9f0a', color: '#1a1205' }} disabled={!code.data} onClick={() => shareCode(code.data, toast)}>Partager</button>
      </div>
      <span className="tiny" style={{ color: '#d6dbe4' }}>Envoyez-le par message : la personne le saisit dans Social et vous devenez amis.</span>
    </div>
    <form className="glass card" onSubmit={add} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <label htmlFor="hx-friend-code" className="sr-only" style={{ position: 'absolute', left: -9999 }}>Code ami</label>
      <input id="hx-friend-code" value={v} onChange={e => setV(e.target.value.toUpperCase())} placeholder="Code ami : HX-…" autoCapitalize="characters" autoComplete="off" style={{ flex: 1, minWidth: 0, background: 'var(--fill)', borderRadius: 10, padding: '10px 12px', border: '1px solid rgba(120,120,128,.25)', fontSize: 16, color: 'var(--ink)', outline: 'none' }} />
      <button className="btn" disabled={busy || !v.trim()}>{busy ? '…' : 'Ajouter'}</button>
    </form>
    {list.loading ? <p className="muted small">Chargement…</p> : L.length ? <List>{L.map(f => <div className="row" key={f.id} style={{ gap: 10 }}>
      <Avatar name={f.display_name} />
      <span className="label"><span className="t">{f.display_name}</span><span className="s">{f.via === 'duo' ? 'ami via le duo' + (f.duo ? ' ' + f.duo : '') : 'ami via code · depuis le ' + frDate(String(f.since).slice(0, 10))}</span></span>
      <button className="small muted" aria-label={'Retirer ' + f.display_name} onClick={() => remove(f)}>Retirer</button>
    </div>)}</List> : <div className="glass card"><Empty icon="team">Pas encore d’amis. Partagez votre code, ou rejoignez un duo : vos partenaires deviennent vos amis automatiquement.</Empty></div>}
  </>
}

export default function Social() {
  const { teams, profile, sessions } = useApp()
  const [claim, setClaim] = useState(false)
  const act = activeTeams(teams, profile.id)
  // Activité des proches : séances récentes où un partenaire de duo est athlète
  const feed = useMemo(() => {
    const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)
    return (sessions || []).filter(s => s.session_date >= since && s.session_date <= todayISO() && !isPlanned(s) && !isQuick(s))
      .flatMap(s => Object.values(s.athletes || {}).filter(u => u && u !== profile.id).map(u => ({ s, u })))
      .slice(0, 6)
  }, [sessions, profile.id])
  return <Page title="Social" subtitle="Équipes, amis, pointage et suivi en direct">
    <LiveNow sessions={sessions} me={profile.id} />
    <Sec title="Mes équipes">
      {act.length ? <List>{act.map(t => <Row key={t.id} icon="team" color={TEAM_KINDS[kindOf(t)].color} title={t.name} sub={teamSub(t, profile.id)} href={'#/equipe/' + t.id} />)}
        <Row icon="plus" color="#8e8e93" title="Créer ou rejoindre une équipe" sub="Duo, relais (4) ou groupe (jusqu’à 30)" href="#/equipe?tous=1" /></List>
        : <List><Row icon="plus" color="#0a84ff" title="Créer ou rejoindre une équipe" sub="Duo Hyrox, relais à 4, ou groupe pour une Hurricane Heat, un marathon, un 10 km…" href="#/equipe?tous=1" /></List>}
    </Sec>
    <Sec title="Pointer et suivre">
      <List>
        <Row icon="timer" color="#30d158" title="Pointer un athlète" sub="Avec le code affiché sur son téléphone" onClick={() => setClaim(true)} />
        <Row icon="heart" color="#ff453a" title="Lien spectateur" sub="Dans une séance : onglet Suivi › partager le lien" href="#/plan/historique" />
      </List>
    </Sec>
    <Sec title="Mes amis"><FriendsBlock /></Sec>
    <List><Row icon="chart" color="#ff9f0a" title="Classements entre amis" sub="Activité du mois, records par atelier" href="#/social/classements" /></List>
    <Sec title="Défis"><ChallengesBlock /></Sec>
    <Sec title="Coach"><CoachBlock /></Sec>
    {feed.length > 0 && <Sec title="Activité">
      <List>{feed.map(({ s, u }) => { const n = nameOf(u, teams, profile)
        return <a key={s.id + u} className="row" href={'#/seance/' + s.id + '/stats'} style={{ gap: 10, color: 'inherit' }}>
          <Avatar name={n} size={32} /><span className="label"><span className="t"><b>{n}</b> · {s.name}</span><span className="s">{frDate(s.session_date)}</span></span><Icon name="chev" size={14} className="chev" /></a> })}</List>
    </Sec>}
    {claim && <ClaimSheet onClose={() => setClaim(false)} />}
  </Page>
}
