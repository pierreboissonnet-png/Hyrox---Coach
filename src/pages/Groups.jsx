// Équipes de plus de 2 (version 2.1) : relais Hyrox (4) et groupe (Hurricane Heat, marathon, semi, 10 km… jusqu'à 30).
// Course commune, membres et progrès, fil des séances, séance de groupe, suivi en direct, chrono du relais.
import React, { useEffect, useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, Sec, List, Row, Seg, Empty, Icon, useToast, useLoad, go } from '../ui.jsx'
import { fmt, frDate, daysUntil, todayISO, SEGS, STATIONS, normPlan } from '../lib/hyrox.js'
import { isCustom, isPlanned, customSummary, stepLabel } from '../lib/custom.js'
import { normData, nextIdx, emptyData, RELAY_SLOTS } from '../lib/session.js'
import { upcoming, RACE_TYPE, kindOf, TEAM_KINDS, activeMembers } from './common.js'
import { Avatar } from './Social.jsx'

const addD = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
/** Durée d'une séance (s) d'après ses données */
export function sessionDur(data) {
  if (!data) return 0
  if (data.format === 'custom') return Math.round(customSummary({ data }).total || 0)
  const cp = (data.cp || []).filter(v => v != null); return cp.length ? Math.round(cp[cp.length - 1] / 1000) : 0
}
const durTxt = s => s >= 3600 ? Math.floor(s / 3600) + ' h ' + String(Math.round(s % 3600 / 60)).padStart(2, '0') : Math.round(s / 60) + ' min'

/** Ordre du relais : plan.order (identifiants), complété par l'ordre d'arrivée */
export function relayOrder(t) {
  const A = activeMembers(t).sort((a, b) => (a.joined_at || '').localeCompare(b.joined_at || '')).map(m => m.user_id)
  const o = ((t.plan && t.plan.order) || []).filter(u => A.includes(u))
  return [...o, ...A.filter(u => !o.includes(u))].slice(0, 4)
}
const relayPart = k => 'Courses ' + (2 * k + 1) + ' et ' + (2 * k + 2) + ' · ' + STATIONS[2 * k].label + ', ' + STATIONS[2 * k + 1].label

export function GroupDetail({ id, root }) {
  const { teams, races, profile, reload } = useApp(), toast = useToast()
  const t = teams.find(x => x.id === id)
  const kind = kindOf(t), K = TEAM_KINDS[kind]
  const q = new URLSearchParams(location.hash.split('?')[1] || ''), tab = q.get('t') || 'membres'
  const setTab = v => go('#/equipe/' + id + (v === 'membres' ? '' : '?t=' + v), true)
  const feed = useLoad(() => api.teams.feed ? api.teams.feed(id, 28) : [], [id])
  const me = t.members.find(m => m.user_id === profile.id), active = me && !me.left_at
  const A = activeMembers(t)
  const tr = upcoming(races.filter(r => r.team_id === id)), next = tr[0]
  const setupMissing = feed.error && /team_feed|function|schema/i.test(String(feed.error.message))

  async function share() {
    const text = `Rejoins ${kind === 'relais' ? 'mon relais' : 'mon groupe'} « ${t.name} » sur Hyrox Coach avec le code ${t.invite_code} : ${location.origin}`
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Invitation copiée') } } catch {}
  }
  async function rename() { const n = (prompt('Nouveau nom de l’équipe', t.name) || '').trim(); if (!n || n === t.name) return; try { await api.teams.update(t.id, { name: n.slice(0, 60) }); await reload(['teams']); toast('Équipe renommée') } catch (e) { toast(e.message) } }
  async function leave() { if (!confirm('Quitter « ' + t.name + ' » ? Vos séances restent à vous.')) return; await api.teams.leave(t.id); await reload(); location.hash = '#/social' }
  function addRace() {
    try { localStorage.setItem('hx-race-prefill', JSON.stringify(kind === 'relais' ? { sport: 'hyrox', format: 'relais', team_id: t.id, division: t.division, category: t.category } : { sport: 'ocr', variant: 'hh12', format: 'solo', team_id: t.id })) } catch {}
    location.hash = '#/plan/courses'
  }

  return <Page back={root ? null : '#/social'} title={t.name} subtitle={K.label + ' · ' + A.length + '/' + K.max + ' membres' + (active ? '' : ' · vous l’avez quitté')}
    actions={root ? <a className="btn glass small" href="#/equipe?tous=1">Mes équipes</a> : null}>
    {next ? <a href={'#/course/' + next.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, color: '#fff', background: '#11151c', borderRadius: 22, marginTop: 0 }}>
      <div style={{ display: 'flex', gap: 8 }}><span className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', color: '#ffb340' }}>COURSE {kind === 'relais' ? 'DU RELAIS' : 'DU GROUPE'}</span><span className="spacer" /><span className="tiny" style={{ color: '#b7bfcc' }}>{frDate(next.race_date)}</span></div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 800, fontSize: 19 }}>{next.name}</div><div className="small" style={{ color: '#b7bfcc' }}>{RACE_TYPE(next)}{next.city ? ' · ' + next.city : ''}</div></div>
        <div className="num" style={{ fontSize: 38, fontWeight: 800, lineHeight: 1 }}>{daysUntil(next.race_date) === 0 ? 'Jour J' : 'J-' + daysUntil(next.race_date)}</div>
      </div>
    </a> : active && <List><Row icon="flag" color="#ff9f0a" title={kind === 'relais' ? 'Programmer le Hyrox Relay' : 'Programmer la course du groupe'} sub="Elle apparaît chez chaque membre (J-X, plan, widgets)" onClick={addRace} /></List>}

    {active && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, margin: '10px 0' }}>
      {[[() => go('#/seance/generer?equipe=' + t.id), 'spark', '#5e5ce6', 'Séance', 'de groupe'],
        [() => setTab('direct'), 'heart', '#ff453a', 'Direct', 'qui court ?'],
        [share, 'copy', '#30d158', 'Inviter', 'code ' + t.invite_code]].map(([fn, i, c, ti, sub]) =>
        <button key={ti} onClick={fn} className="glass card" style={{ margin: 0, padding: '10px 12px', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start', textAlign: 'left', border: 0, font: 'inherit' }}><Icon name={i} size={20} style={{ color: c }} /><b style={{ fontSize: 14 }}>{ti}</b><span className="tiny muted">{sub}</span></button>)}
    </div>}

    <div className="sticky-tabs" style={{ marginBottom: 10 }}><Seg value={tab} onChange={setTab} options={[['membres', 'Membres'], ['fil', 'Fil'], ['direct', 'Direct'], ['courses', 'Courses']]} /></div>
    {setupMissing && <div className="glass card small muted">Fil, direct et séances de groupe arrivent avec la mise à jour du serveur (script <b>v2-1-equipes.sql</b>).</div>}
    {tab === 'membres' && <Members t={t} feed={feed.data || []} kind={kind} active={active} />}
    {tab === 'fil' && <Feed t={t} feed={feed} />}
    {tab === 'direct' && <GroupLive t={t} />}
    {tab === 'courses' && <List>
      {races.filter(r => r.team_id === id).sort((a, b) => b.race_date.localeCompare(a.race_date)).map(r => <Row key={r.id} icon="flag" color="#ff9f0a" title={r.name} sub={frDate(r.race_date) + ' · ' + RACE_TYPE(r)} value={r.result_seconds ? fmt(r.result_seconds) : r.goal_seconds ? fmt(r.goal_seconds) : ''} href={'#/course/' + r.id} />)}
      {active && <Row icon="plus" color="#ff9f0a" title="Ajouter une course" sub="Visible par tous les membres" onClick={addRace} />}
    </List>}
    {active && <div className="row-gap" style={{ marginTop: 16 }}>
      <button className="btn glass small" onClick={share}><Icon name="copy" size={16} />Inviter ({t.invite_code})</button>
      <button className="btn glass small" onClick={rename}>Renommer</button>
      <span className="spacer" /><button className="btn plain small" style={{ color: 'var(--bad)' }} onClick={leave}>Quitter</button></div>}
  </Page>
}

/** Membres et progrès (séances des 7 et 28 derniers jours) ; relais : ordre de passage et chrono commun */
function Members({ t, feed, kind, active }) {
  const { profile, reload, user } = useApp(), toast = useToast()
  const today = todayISO(), d7 = addD(today, -6)
  const real = feed.filter(x => !isPlanned(x) && !(x.data && x.data.quick))
  const stat = uid => { const L = real.filter(x => x.user_id === uid); const w = L.filter(x => x.session_date >= d7); return { n7: w.length, n28: L.length, t7: w.reduce((a, x) => a + sessionDur(x.data), 0) } }
  const A = activeMembers(t), order = kind === 'relais' ? relayOrder(t) : null
  const rows = (order ? order.map(u => A.find(m => m.user_id === u)).filter(Boolean) : [...A].sort((a, b) => stat(b.user_id).n7 - stat(a.user_id).n7))
  async function move(k, dir) {
    const o = [...order], j = k + dir; if (j < 0 || j >= o.length) return
    ;[o[k], o[j]] = [o[j], o[k]]
    try { await api.teams.update(t.id, { plan: { ...(t.plan || {}), order: o } }); await reload(['teams']) } catch (e) { toast(e.message) }
  }
  async function relaySim() {
    const o = relayOrder(t); if (o.length < 2) return toast('Il faut au moins 2 membres dans le relais')
    const athletes = {}, names = {}
    o.forEach((u, k) => { const w = RELAY_SLOTS[k]; athletes[w] = u; names[w] = (A.find(m => m.user_id === u) || {}).profile.display_name })
    try {
      const s = await api.sessions.save({ owner: user.id, team_id: t.id, kind: 'simulation', session_date: todayISO(), name: 'Relais ' + t.name + ' du ' + frDate(todayISO()).slice(0, 5),
        athletes, names, data: { ...emptyData(1), relay4: true }, plan: normPlan(t.plan) })
      await reload(['sessions']); location.hash = '#/seance/' + s.id + '/chrono'
    } catch (e) { toast(e.message) }
  }
  return <>
    {kind === 'relais' && <p className="small muted" style={{ margin: '0 4px 8px' }}>Hyrox Relay : chacun fait 2 courses et 2 ateliers, dans l’ordre ci-dessous. Flèches pour changer l’ordre.</p>}
    <List>{rows.map((m, k) => { const st = stat(m.user_id)
      return <div className="row" key={m.user_id} style={{ gap: 10 }}>
        <Avatar name={m.profile.display_name} />
        <span className="label"><span className="t">{order ? (k + 1) + '. ' : ''}{m.profile.display_name}{m.user_id === profile.id ? ' (moi)' : ''}</span>
          <span className="s">{order ? relayPart(k) : st.n28 ? st.n7 + ' séance' + (st.n7 > 1 ? 's' : '') + ' cette semaine' + (st.t7 ? ' · ' + durTxt(st.t7) : '') + ' · ' + st.n28 + ' sur 28 j' : 'pas de séance depuis 4 semaines'}</span></span>
        {order && active && <span style={{ display: 'flex', gap: 2 }}>
          <button className="icon-btn" aria-label={'Monter ' + m.profile.display_name} disabled={k === 0} onClick={() => move(k, -1)} style={{ width: 30, height: 30 }}>↑</button>
          <button className="icon-btn" aria-label={'Descendre ' + m.profile.display_name} disabled={k === rows.length - 1} onClick={() => move(k, 1)} style={{ width: 30, height: 30 }}>↓</button></span>}
      </div> })}
      {A.length < TEAM_KINDS[kind].max && <Row icon="plus" color="#8e8e93" title={'Code d’invitation : ' + t.invite_code} sub={kind === 'relais' ? (4 - A.length) + ' place(s) libre(s)' : 'À partager à vos coéquipiers'} chev={false} />}
    </List>
    {kind === 'relais' && active && <>
      <h2 className="sec">Chrono du relais</h2>
      <List><Row icon="timer" color="#30d158" title="Nouvelle simulation relais" sub="Un téléphone pointe ; chaque montre affiche qui est en piste et le passage de relais" onClick={relaySim} /></List>
    </>}
    {kind === 'groupe' && <p className="foot">Classement par nombre de séances cette semaine. Le fil montre les séances (nom, date, durée), jamais le cardio ni les données de santé.</p>}
  </>
}

function Feed({ t, feed }) {
  const { profile, sessions } = useApp()
  const L = (feed.data || []).filter(x => !isPlanned(x) && !(x.data && x.data.quick)).slice(0, 60)
  if (feed.loading) return <p className="muted small">Chargement…</p>
  if (!L.length) return <div className="glass card"><Empty icon="team">Pas encore de séance dans le groupe ces 4 dernières semaines.</Empty></div>
  return <List>{L.map(x => { const dur = sessionDur(x.data), mine = sessions.some(s => s.id === x.id)
    const inner = <><Avatar name={x.display_name} size={32} />
      <span className="label"><span className="t"><b>{x.user_id === profile.id ? 'Moi' : x.display_name}</b> · {x.name}</span>
        <span className="s">{frDate(x.session_date)}{dur ? ' · ' + durTxt(dur) : ''}{x.kind === 'course' ? ' · course' : x.kind === 'simulation' ? ' · simulation' : ''}{x.team_id === t.id ? ' · séance du groupe' : ''}</span></span></>
    return mine ? <a key={x.id} className="row" href={'#/seance/' + x.id + '/stats'} style={{ gap: 10, color: 'inherit' }}>{inner}<Icon name="chev" size={14} className="chev" /></a> : <div key={x.id} className="row" style={{ gap: 10 }}>{inner}</div> })}</List>
}

/** Où en est chacun : séances démarrées par les membres (rafraîchi toutes les 15 s) */
export function liveState(x, now) {
  const d = x.data || {}, t0 = d.startedAt
  if (d.format === 'custom') {
    const steps = d.steps || [], cur = steps.findIndex(s => s.e == null), done = cur < 0
    const end = done ? Math.max(0, ...steps.map(s => s.e || 0)) : null
    return { done, el: done ? end / 1000 : (now - t0) / 1000, step: done ? 'Terminé' : stepLabel(steps[cur]) + ' · étape ' + (cur + 1) + '/' + steps.length, pct: steps.length ? (done ? 1 : cur / steps.length) : 0 }
  }
  const nd = normData(d), i = nextIdx(nd), done = i < 0
  return { done, el: done ? nd.cp[nd.cp.length - 1] / 1000 : (now - t0) / 1000, step: done ? 'Terminé' : SEGS[i].label + ' · ' + (i + 1) + '/' + SEGS.length, pct: done ? 1 : i / SEGS.length }
}
function GroupLive({ t }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState(''), [now, setNow] = useState(Date.now())
  useEffect(() => {
    let stop = false
    const load = () => api.teams.live(t.id).then(r => { if (!stop) { setRows(r); setErr('') } }).catch(e => !stop && setErr(e.message))
    load(); const a = setInterval(load, 15e3), b = setInterval(() => setNow(Date.now()), 1000)
    return () => { stop = true; clearInterval(a); clearInterval(b) }
  }, [t.id])
  if (err) return <div className="glass card small muted">{/team_live|function/i.test(err) ? 'Le suivi en direct arrive avec la mise à jour du serveur (script v2-1-equipes.sql).' : err}</div>
  if (!rows) return <p className="muted small">Chargement…</p>
  // Une ligne par personne et par séance (dans un relais, la séance commune n'apparaît qu'une fois)
  const seen = new Set(), L = rows.filter(x => !seen.has(x.id) && seen.add(x.id)).map(x => ({ x, st: liveState(x, now) })).sort((a, b) => a.st.done - b.st.done)
  if (!L.length) return <div className="glass card"><Empty icon="heart">Personne n’est en piste. Le jour J, chacun lance sa séance sur sa montre ou son téléphone : elle apparaît ici en direct.</Empty></div>
  return <>
    <List>{L.map(({ x, st }) => <div className="row stack" key={x.id} style={{ gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
        <Avatar name={x.display_name} size={32} />
        <span className="label"><span className="t"><b>{x.athletes && x.athletes.C ? Object.values(x.names || {}).filter(Boolean).join(', ') : x.display_name}</b> · {x.name}</span><span className="s">{st.step}</span></span>
        <span className="num" style={{ fontWeight: 800, fontSize: 18, color: st.done ? 'var(--good)' : 'inherit' }}>{fmt(Math.max(0, st.el))}</span>
      </div>
      <div className="progress" style={{ width: '100%', margin: 0 }}><i style={{ width: Math.round(st.pct * 100) + '%' }} /></div>
    </div>)}</List>
    <p className="foot">Mis à jour toutes les 15 secondes. Seuls les séances et les temps sont partagés, pas le cardio.</p>
  </>
}
