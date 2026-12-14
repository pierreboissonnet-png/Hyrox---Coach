// Mode spectateur, côté athlète (onglet « Spectateurs » d'une séance) :
// avant et pendant la course : lien de suivi à partager (QR code), réglages, spectateurs présents ;
// après la course : résumé des encouragements reçus et du tchat des spectateurs (photos, vidéos, téléchargement).
import React, { useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { zipSync, strToU8 } from 'fflate'
import { api } from '../lib/api.js'
import { fmt } from '../lib/hyrox.js'
import { List, Row, Switch, Seg, Empty, Icon, useToast } from '../ui.jsx'

const COL = { A: '#ff9f0a', B: '#0a84ff' }
const hhmm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const OPTS = [['hr', 'Afficher le cardio', 'FC en direct, courbe et zones'], ['plan', 'Afficher le plan et les écarts', 'Objectifs, avance ou retard'], ['enc', 'Encouragements sur la montre', 'Seulement en course ou en pause'], ['chat', 'Tchat des spectateurs', 'Messages, photos et vidéos (visibles par vous après la course)']]
const EMO = /\p{Extended_Pictographic}/gu

export default function Fans({ s, finished, who, duo }) {
  const toast = useToast()
  const [sp, setSp] = useState(undefined), [err, setErr] = useState(null)
  const [msgs, setMsgs] = useState(null), [viewers, setViewers] = useState([])
  const [tab, setTab] = useState(finished ? 'enc' : 'share')
  const unsupported = !api.spectate
  async function load() {
    try {
      const x = await api.spectate.get(s.id); setSp(x || null)
      if (x) { api.spectate.msgs(s.id).then(setMsgs).catch(() => setMsgs([])); api.spectate.viewers(s.id).then(setViewers).catch(() => {}) }
    } catch (e) { setErr(/does not exist|schema cache/.test(e.message) ? 'Le mode spectateur n’est pas encore activé (script supabase/spectateur.sql à lancer).' : e.message) }
  }
  useEffect(() => { if (!unsupported) load() }, [s.id])
  useEffect(() => { if (unsupported || !sp || finished) return; const h = setInterval(() => api.spectate.viewers(s.id).then(setViewers).catch(() => {}), 20e3); return () => clearInterval(h) }, [sp && sp.token, finished])
  if (unsupported) return <div className="glass card"><Empty icon="spark">Le mode spectateur n’est pas disponible en démo.</Empty></div>
  if (err) return <div className="glass card"><p className="muted">{err}</p></div>
  if (sp === undefined) return <p className="muted">Chargement…</p>

  const url = sp ? location.origin + location.pathname + '#/suivre/' + sp.token : null
  const opts = { hr: true, plan: true, enc: true, chat: true, ...((sp && sp.opts) || {}) }
  const live = viewers.filter(v => Date.now() - Date.parse(v.seen_at) < 120e3)
  async function setOpt(k, v) { const o = { ...opts, [k]: v }; setSp({ ...sp, opts: o }); try { await api.spectate.update(s.id, { opts: o }) } catch (e) { toast(e.message); load() } }
  async function revoke(v) { try { setSp(await api.spectate.update(s.id, { revoked: v })) } catch (e) { toast(e.message) } }
  const enc = (msgs || []).filter(m => m.kind === 'enc'), chat = (msgs || []).filter(m => m.kind === 'chat')

  return <>
    {finished && sp && <Seg value={tab} onChange={setTab} options={[['enc', `Encouragements${enc.length ? ' (' + enc.length + ')' : ''}`], ['chat', 'Tchat'], ['share', 'Lien']]} />}
    {(tab === 'share' || !sp) && (!sp ? <div className="glass card" style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 40 }}>👀</div>
      <h3 style={{ margin: '6px 0' }}>Suivi en direct pour vos proches</h3>
      <p className="muted small">Un lien à partager, ouvrable sans compte dans un navigateur : temps, cardio, arrivée estimée, encouragements sur votre montre et tchat avec photos et vidéos. Il expire 24 h après la course.</p>
      <CreateBtn s={s} onDone={x => { setSp(x); load() }} toast={toast} />
    </div> : <>
      <div className="glass card" style={{ display: 'flex', gap: 14, alignItems: 'center', opacity: sp.revoked ? .5 : 1 }}>
        <QR text={url} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="small muted">Lien de suivi{sp.revoked ? ' (désactivé)' : ''}</div>
          <div style={{ fontWeight: 600, wordBreak: 'break-all', fontSize: 13 }}>{url}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button className="btn small" disabled={sp.revoked} onClick={() => navigator.share ? navigator.share({ title: 'Suivez ma course en direct', url }).catch(() => {}) : navigator.clipboard.writeText(url).then(() => toast('Lien copié'))}>Envoyer</button>
            <button className="btn glass small" disabled={sp.revoked} onClick={() => navigator.clipboard.writeText(url).then(() => toast('Lien copié'))}>Copier</button>
            <a className="btn glass small" href={'#/suivre/' + sp.token}>Voir</a>
          </div>
        </div>
      </div>
      <List>{OPTS.map(([k, t, sub]) => <Row key={k} title={t} sub={sub}><Switch checked={opts[k]} onChange={v => setOpt(k, v)} label={t} /></Row>)}</List>
      <p className="foot">{live.length ? `👀 ${live.length} spectateur${live.length > 1 ? 's' : ''} en ce moment${live.some(v => v.name) ? ' : ' + [...new Set(live.map(v => v.name).filter(Boolean))].slice(0, 5).join(', ') : ''}` : 'Aucun spectateur pour le moment.'}{viewers.length > live.length ? ` · ${viewers.length} au total` : ''}</p>
      <List><Row title={sp.revoked ? 'Réactiver le lien' : 'Désactiver le lien'} sub={sp.revoked ? 'Les spectateurs pourront de nouveau suivre la course' : 'Plus personne ne pourra ouvrir la page de suivi'} onClick={() => revoke(!sp.revoked)} /></List>
      {!finished && <p className="foot">Pendant la course, les encouragements s'affichent sur la montre seulement en course ou en pause (jamais pendant l'effort) ; le tchat sera visible ici après l'arrivée.</p>}
    </>)}
    {sp && tab === 'enc' && <EncSummary enc={enc} who={who} duo={duo} onHide={(id, h) => api.spectate.hide(id, h).then(() => setMsgs(L => L.map(m => m.id === id ? { ...m, hidden: h } : m))).catch(e => toast(e.message))} />}
    {sp && tab === 'chat' && <ChatSummary s={s} chat={chat} enc={enc} who={who} toast={toast} onHide={(id, h) => api.spectate.hide(id, h).then(() => setMsgs(L => L.map(m => m.id === id ? { ...m, hidden: h } : m))).catch(e => toast(e.message))} />}
  </>
}

function CreateBtn({ s, onDone, toast }) {
  const [busy, setBusy] = useState(false)
  return <button className="btn block" disabled={busy} onClick={async () => {
    setBusy(true)
    try { const u = await api.auth.user(); onDone(await api.spectate.create(s.id, u.id)) } catch (e) { toast(/does not exist|schema cache/.test(e.message) ? 'Mode spectateur pas encore activé (supabase/spectateur.sql)' : e.message) } finally { setBusy(false) }
  }}><Icon name="upload" size={18} />Créer le lien de suivi</button>
}

function QR({ text }) {
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }) }, [text])
  return <div style={{ width: 110, height: 110, background: '#fff', borderRadius: 12, padding: 4, flex: 'none' }} dangerouslySetInnerHTML={{ __html: svg }} />
}

const Seen = ({ m, who }) => {
  const L = Object.entries(m.shown || {})
  return L.length ? <span className="small" style={{ color: 'var(--good)' }}>✓ vu {L.map(([w, t]) => (L.length > 1 || m.to_slot === 'AB' ? who(w) + ' ' : '') + 'à ' + hhmm(t)).join(', ')}</span>
    : <span className="small muted">non affiché sur la montre</span>
}
const Chip = ({ children }) => <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: 'var(--fill)', marginRight: 6 }}>{children}</span>
const avColor = n => ['#30d158', '#bf5af2', '#ff375f', '#64d2ff', '#ffd60a', '#ff9f0a'][[...String(n || '')].reduce((a, c) => a + c.codePointAt(0), 0) % 6]
const Av = ({ n }) => <span style={{ width: 30, height: 30, borderRadius: '50%', background: avColor(n), color: '#000', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{(n || '?')[0].toUpperCase()}</span>

function EncSummary({ enc, who, duo, onHide }) {
  if (!enc.length) return <div className="glass card"><Empty icon="spark">Aucun encouragement reçu pour cette course.</Empty></div>
  const people = new Set(enc.map(m => m.viewer)).size
  const emo = {}; enc.forEach(m => (String(m.body || '').match(EMO) || []).forEach(e => { emo[e] = (emo[e] || 0) + 1 }))
  const top = Object.entries(emo).sort((a, b) => b[1] - a[1]).slice(0, 4)
  return <>
    <div className="card" style={{ background: 'linear-gradient(135deg,#ff9f0a,#ff6a00)', color: '#000', borderRadius: 18 }}>
      <div style={{ fontWeight: 800, fontSize: 24 }}>{enc.length} encouragement{enc.length > 1 ? 's' : ''}</div>
      <div style={{ fontWeight: 600, opacity: .8, fontSize: 14 }}>de {people} personne{people > 1 ? 's' : ''}{top.length ? ' · ' + top.map(([e, n]) => e + ' ' + n).join(' ') : ''}</div>
    </div>
    <List>{enc.map(m => <div className="row" key={m.id} style={{ alignItems: 'flex-start', gap: 10, opacity: m.hidden ? .45 : 1 }}>
      <Av n={m.name} />
      <span className="label"><span className="t"><b>{m.name}</b> <span className="small muted">{hhmm(m.created_at)}{duo && m.to_slot !== 'AB' ? ' · à ' + who(m.to_slot) : ''}</span></span>
        <span style={{ fontSize: 15 }}>{m.body}</span>
        <span style={{ marginTop: 4, display: 'block' }}>{m.seg && <Chip>{m.seg}{m.race_s != null && m.seg !== 'Avant le départ' ? ' · ' + fmt(m.race_s) : ''}</Chip>}<Seen m={m} who={who} /></span></span>
      <button className="small muted" onClick={() => onHide(m.id, !m.hidden)}>{m.hidden ? 'Afficher' : 'Masquer'}</button>
    </div>)}</List>
  </>
}

function ChatSummary({ s, chat, enc, who, toast, onHide }) {
  const [urls, setUrls] = useState({}), [busy, setBusy] = useState(false)
  const media = chat.filter(m => m.media && !m.hidden)
  useEffect(() => { api.spectate.urls(chat.filter(m => m.media).map(m => m.media)).then(setUrls).catch(() => {}) }, [chat.length])
  if (!chat.length) return <div className="glass card"><Empty icon="heart">Pas de message des spectateurs pour cette course.</Empty></div>
  const nImg = media.filter(m => m.media_type !== 'video').length, nVid = media.length - nImg
  // Messages regroupés par moment de course
  const groups = []; chat.forEach(m => { const k = m.seg || '—'; const g = groups[groups.length - 1]; if (g && g.k === k) g.L.push(m); else groups.push({ k, t: m.race_s, L: [m] }) })
  async function download() {
    setBusy(true)
    try {
      const files = {}, line = m => `[${hhmm(m.created_at)}${m.seg ? ' · ' + m.seg : ''}] ${m.name} : ${m.body || ''}${m.media ? ' (' + m.media.split('/').pop() + ')' : ''}`
      files['tchat.txt'] = strToU8(`${s.name} — tchat des spectateurs\n\n` + chat.filter(m => !m.hidden).map(line).join('\n') + '\n')
      files['encouragements.txt'] = strToU8(`${s.name} — encouragements\n\n` + enc.filter(m => !m.hidden).map(line).join('\n') + '\n')
      for (const m of media) { const u = urls[m.media]; if (!u) continue; const r = await fetch(u); if (r.ok) files['medias/' + m.media.split('/').pop()] = new Uint8Array(await r.arrayBuffer()) }
      const blob = new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (s.name || 'course').replace(/[^\p{L}\p{N} _-]/gu, '') + ' - spectateurs.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } catch (e) { toast('Téléchargement impossible : ' + e.message) } finally { setBusy(false) }
  }
  return <>
    {media.length > 0 && <><h2 className="sec">Photos et vidéos <span className="muted small" style={{ fontWeight: 500 }}>{nImg} photo{nImg > 1 ? 's' : ''} · {nVid} vidéo{nVid > 1 ? 's' : ''}</span></h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 4 }}>{media.map(m => <a key={m.id} href={urls[m.media]} target="_blank" rel="noreferrer" style={{ aspectRatio: '1', borderRadius: 10, overflow: 'hidden', background: 'var(--fill)', position: 'relative', display: 'block' }}>
        {urls[m.media] && (m.media_type === 'video' ? <video src={urls[m.media] + '#t=0.5'} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <img src={urls[m.media]} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />)}
        {m.media_type === 'video' && <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 32, height: 32, borderRadius: '50%', background: 'rgba(0,0,0,.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>▶</span>}
      </a>)}</div></>}
    <h2 className="sec">Messages <span className="muted small" style={{ fontWeight: 500 }}>{chat.length} · par moment de course</span></h2>
    <List>{groups.map((g, k) => <div className="row stack" key={k} style={{ alignItems: 'stretch' }}>
      <span><Chip>{g.k}{g.t != null && g.k !== 'Avant le départ' ? ' · ' + fmt(g.t) : ''}</Chip></span>
      {g.L.map(m => <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', opacity: m.hidden ? .45 : 1, marginTop: 4 }}>
        <span style={{ flex: 1, fontSize: 15 }}><b>{m.name}</b> {m.body}{m.media ? (m.media_type === 'video' ? ' 🎬 vidéo' : ' 📷 photo') : ''}</span>
        <button className="small muted" onClick={() => onHide(m.id, !m.hidden)}>{m.hidden ? 'Afficher' : 'Masquer'}</button>
      </div>)}
    </div>)}</List>
    <button className="btn glass block" disabled={busy} onClick={download} style={{ marginTop: 12 }}><Icon name="upload" size={18} style={{ transform: 'rotate(180deg)' }} />{busy ? 'Préparation…' : 'Tout télécharger (photos, vidéos, messages)'}</button>
    <p className="foot">Photos et vidéos gardées 90 jours. Un message masqué disparaît du résumé et du téléchargement.</p>
  </>
}

/** Accueil : courses à suivre en direct (liens ouverts récemment, courses en cours des équipes dont je fais partie) */
export function LiveNow({ sessions, me }) {
  const [team, setTeam] = useState([])
  const follows = useMemo(() => { try { return JSON.parse(localStorage.getItem('hx-follow') || '[]').filter(f => Date.now() - f.at < 36 * 3600e3) } catch { return [] } }, [])
  const running = useMemo(() => (sessions || []).filter(s => {
    const d = s.data || {}, started = d.startedAt != null && Date.now() - d.startedAt < 4 * 3600e3
    const done = d.format === 'custom' ? (d.steps || []).length && d.steps.every(x => x.e != null) : Array.isArray(d.cp) && d.cp.length && d.cp[d.cp.length - 1] != null
    const mine = s.athletes && (s.athletes.A === me || s.athletes.B === me)
    return started && !done && !mine
  }), [sessions, me])
  useEffect(() => {
    if (!api.spectate || !running.length) return
    Promise.all(running.slice(0, 5).map(s => api.spectate.get(s.id).then(x => x && !x.revoked ? { token: x.token, title: s.name } : null).catch(() => null))).then(L => setTeam(L.filter(Boolean)))
  }, [running.map(s => s.id).join()])
  const all = [...team, ...follows.filter(f => !team.some(t => t.token === f.token))]
  if (!all.length) return null
  return <List>{all.slice(0, 4).map(f => <Row key={f.token} icon="heart" color="#ff453a" title={f.title} sub="Suivre en direct" href={'#/suivre/' + f.token} />)}</List>
}
