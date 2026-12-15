// Mode spectateur : page publique ouverte avec le lien de suivi (#/suivre/<jeton>), sans compte.
// Direct (temps, écart au plan, arrivée estimée, atelier en cours), Cardio, Temps, Tchat (photos et vidéos),
// encouragements envoyés sur la montre des athlètes, notifications aux étapes clés tant que la page est ouverte.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { SB_URL, SB_KEY, sbClient } from '../lib/api.js'
import { SEGS, STATION, normPlan, fmt, fd } from '../lib/hyrox.js'
import { normData, nextIdx, segStart } from '../lib/session.js'
import { eta, splitRows, workShare, runPace, zoneTimes, recovery, progress, ENC_MAX, CHAT_MAX, EMOJIS, PRESETS } from '../lib/spectate.js'
import { ZONE_COLORS, ZONE_LABELS } from '../lib/live.js'

const COL = { A: '#ff9f0a', B: '#0a84ff' }
const ls = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch {} } }
function viewerId() {
  let v = ls.get('hx-spec-viewer')
  if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); ls.set('hx-spec-viewer', v) }
  return v
}
const hhmm = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const nchars = s => [...String(s || '')].length
async function call(op, payload) {
  const r = await fetch(SB_URL + '/functions/v1/spectate', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, body: JSON.stringify({ op, ...payload }) })
  let j = null; try { j = await r.json() } catch {}
  if (!r.ok) { const e = new Error((j && j.error) || 'Erreur ' + r.status); e.status = r.status; e.expired = j && j.expired; throw e }
  return j
}
function useTick(ms = 1000) { const [, t] = useState(0); useEffect(() => { const h = setInterval(() => t(x => x + 1), ms); return () => clearInterval(h) }, [ms]); return Date.now() }

export default function Spectate({ token }) {
  const viewer = useMemo(viewerId, [])
  const [name, setName0] = useState(ls.get('hx-spec-name') || '')
  const setName = v => { setName0(v); ls.set('hx-spec-name', v) }
  const [st, setSt] = useState(null), [err, setErr] = useState(null)
  const [chat, setChat] = useState([]), chatMax = useRef(0)
  const [series, setSeries] = useState(null)
  const [tab, setTab] = useState('direct')
  const [sheet, setSheet] = useState(null)
  const [toast, setToast] = useState(null)
  const [notif, setNotif] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted' && ls.get('hx-spec-notif') === '1')
  const prev = useRef(null), lastSeries = useRef(0), seenChat = useRef(0)
  const [unread, setUnread] = useState(0)
  const now = useTick(1000)

  async function poll() {
    const wantSeries = Date.now() - lastSeries.current > 30e3
    try {
      const j = await call('view', { token, viewer, name, since: chatMax.current, series: wantSeries })
      setErr(null); setSt(j)
      if (!prev.current) { try { const L = JSON.parse(localStorage.getItem('hx-follow') || '[]').filter(f => f.token !== token); L.unshift({ token, title: Object.values(j.names).join(' & ') + ' · ' + j.session.name, at: Date.now() }); localStorage.setItem('hx-follow', JSON.stringify(L.slice(0, 10))) } catch {} }
      if (j.hrSeries) { setSeries(j.hrSeries); lastSeries.current = Date.now() }
      if (j.chat && j.chat.length) { chatMax.current = Math.max(chatMax.current, ...j.chat.map(m => m.id)); setChat(c => [...c, ...j.chat.filter(m => !c.some(x => x.id === m.id))]) }
      events(j)
    } catch (e) { setErr(e) }
  }
  useEffect(() => { poll(); const h = setInterval(() => { if (!document.hidden || notif) poll() }, 3000); return () => clearInterval(h) }, [token, notif])
  useEffect(() => { if (tab === 'tchat') { seenChat.current = chatMax.current; setUnread(0) } else setUnread(chat.filter(m => m.id > seenChat.current && !m.me).length) }, [chat, tab])

  // Étapes clés : départ, fin de chaque atelier, arrivée (toast + notification si activée)
  function events(j) {
    const d = normData(j.session.data), p = { started: d.startedAt != null, st: progress(d).stations, done: j.session.done }
    const o = prev.current; prev.current = p
    if (!o) return
    const who = Object.values(j.names).join(' & ')
    const plan = normPlan(j.session.plan)
    let msg = null
    if (!o.started && p.started) msg = [`${who} sont partis ! 🏁`, 'Suivez la course en direct']
    else if (p.done && !o.done) msg = [`${who} : arrivée ! 🎉`, 'Temps final ' + fmt(d.cp[d.cp.length - 1] / 1000)]
    else if (p.st > o.st) {
      const idx = SEGS.findIndex((g, k) => g.type === 'st' && SEGS.slice(0, k + 1).filter(x => x.type === 'st').length === p.st)
      const g = SEGS[idx], t = d.cp[idx] != null ? d.cp[idx] / 1000 : null, e = eta(d, plan, Date.now())
      let planCum = 0; for (let k = 0; k <= idx; k++) planCum += +plan.obj[SEGS[k].id] || 0
      msg = [`${STATION[g.id].label} terminé · ${fmt(t)}`, (j.session.plan ? fd(t - planCum) + ' sur le plan · ' : '') + 'arrivée estimée ' + hhmm(e.at)]
    }
    if (!msg) return
    setToast(msg.join(' · ')); setTimeout(() => setToast(null), 6000)
    if (notif && typeof Notification !== 'undefined' && Notification.permission === 'granted') { try { new Notification(msg[0], { body: msg[1], tag: 'hx-' + token }) } catch {} }
  }
  async function toggleNotif() {
    if (notif) { setNotif(false); ls.set('hx-spec-notif', '0'); return }
    if (typeof Notification === 'undefined') { setToast("Ce navigateur ne permet pas les notifications. Sur iPhone : ajoutez la page à l'écran d'accueil."); setTimeout(() => setToast(null), 6000); return }
    const p = await Notification.requestPermission()
    if (p === 'granted') { setNotif(true); ls.set('hx-spec-notif', '1'); setToast('Notifications activées : départ, chaque atelier, arrivée'); setTimeout(() => setToast(null), 4000) }
  }

  if (err && !st) return <Shell><div className="sp-card sp-center"><div style={{ fontSize: 40 }}>{err.expired ? '🏁' : '🔗'}</div><h2>{err.expired ? 'Suivi terminé' : 'Lien indisponible'}</h2><p className="sp-mut">{err.message}</p></div></Shell>
  if (!st) return <Shell><div className="sp-card sp-center"><p className="sp-mut">Chargement de la course…</p></div></Shell>

  const s = st.session, d = normData(s.data), custom = s.data && s.data.format === 'custom'
  const plan = normPlan(s.plan), hasPlan = !!s.plan
  const started = d.startedAt != null
  const live = started && !s.done
  const est = !custom && started ? eta(d, plan, now) : null
  const names = st.names, slots = st.slots
  const title = slots.map(w => names[w]).join(' & ')
  const tabs = [['direct', 'Direct'], st.opts.hr && ['cardio', 'Cardio'], !custom && ['temps', 'Temps'], st.opts.chat && ['tchat', 'Tchat']].filter(Boolean)

  return <Shell>
    <div className="sp-head">
      <div style={{ minWidth: 0 }}><div className="sp-h1">{title}</div><div className="sp-mut sp-s12">{[s.name, s.team].filter(Boolean).join(' · ')}</div></div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button className={'sp-icon' + (notif ? ' on' : '')} onClick={toggleNotif} title="Notifications">🔔</button>
        {live ? <span className="sp-live"><i />EN DIRECT</span> : s.done ? <span className="sp-badge">TERMINÉ</span> : <span className="sp-badge">AVANT LE DÉPART</span>}
      </div>
    </div>
    <div className="sp-tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'tchat' && unread > 0 && <b className="sp-dot">{unread}</b>}</button>)}</div>
    {tab === 'direct' && <Direct st={st} d={d} plan={plan} hasPlan={hasPlan} est={est} now={now} custom={custom} />}
    {tab === 'cardio' && <Cardio st={st} d={d} series={series} now={now} />}
    {tab === 'temps' && <Temps d={d} plan={plan} hasPlan={hasPlan} est={est} names={names} />}
    {tab === 'tchat' && <Chat token={token} viewer={viewer} name={name} needName={() => setSheet('name')} chat={chat} onSent={poll} setToast={m => { setToast(m); setTimeout(() => setToast(null), 5000) }} />}
    {tab !== 'tchat' && <div className="sp-actions">
      {st.opts.enc && <button className="sp-btn" onClick={() => setSheet(name ? 'enc' : 'name-enc')}>💪 Encourager</button>}
      <button className="sp-btn" onClick={() => share(setToast)}>↗ Partager</button>
    </div>}
    {tab !== 'tchat' && <p className="sp-foot">{st.viewers > 0 ? `👀 ${st.viewers} spectateur${st.viewers > 1 ? 's' : ''}` : ''}{st.enc_count ? ` · 💪 ${st.enc_count} encouragement${st.enc_count > 1 ? 's' : ''}` : ''}<br />Suivi en direct Hyrox Coach · mis à jour toutes les 3 s</p>}
    {(sheet === 'name' || sheet === 'name-enc') && <NameSheet name={name} onClose={() => setSheet(null)} onSave={v => { setName(v); setSheet(sheet === 'name-enc' ? 'enc' : null) }} />}
    {sheet === 'enc' && <EncSheet token={token} viewer={viewer} name={name} st={st} onClose={() => setSheet(null)} onSent={() => { poll(); setToast('Envoyé 💪 Il s\'affichera sur la montre à la prochaine course ou pause'); setTimeout(() => setToast(null), 5000) }} rename={() => setSheet('name-enc')} />}
    {toast && <div className="sp-toast">{toast}</div>}
  </Shell>
}

function share(setToast) {
  const url = location.href
  if (navigator.share) navigator.share({ title: 'Course en direct', url }).catch(() => {})
  else navigator.clipboard.writeText(url).then(() => { setToast('Lien copié'); setTimeout(() => setToast(null), 3000) })
}
function Shell({ children }) { return <div className="spx"><div className="sp-wrap">{children}</div></div> }

// --------------------------------------------------------------------- Direct
function Direct({ st, d, plan, hasPlan, est, now, custom }) {
  const v = st.view, s = st.session, started = d.startedAt != null
  const total = !started ? 0 : s.done ? (custom ? null : d.cp[d.cp.length - 1] / 1000) : (now - d.startedAt) / 1000
  const i = nextIdx(d), pr = progress(d)
  return <>
    <div className="sp-card">
      <div className="sp-row">
        <div><div className="sp-k">{s.done ? 'TEMPS FINAL' : 'TEMPS DE COURSE'}</div><div className="sp-big">{started ? fmt(total != null ? total : (v && v.end ? (v.end - d.startedAt) / 1000 : 0)) : '0:00'}</div></div>
        {hasPlan && v && v.gap != null && !s.done && (() => { const g = v.gap + Math.max(0, v.seg0 && v.segT ? (now - v.seg0) / 1000 - v.segT : 0)   // en direct : le dépassement de l'objectif du segment s'ajoute
          return <div style={{ textAlign: 'right' }}><div className="sp-k">VS PLAN</div><div className={'sp-gap ' + (g > 0.5 ? 'o' : 'g')}>{fd(g)}</div><div className="sp-mut sp-s11">en direct</div></div> })()}
        {hasPlan && s.done && est && <div style={{ textAlign: 'right' }}><div className="sp-k">VS PLAN</div><div className={'sp-gap ' + (est.total > est.planTotal ? 'o' : 'g')}>{fd(est.total - est.planTotal)}</div></div>}
      </div>
      {!custom && <><div className="sp-segs">{SEGS.map((g, k) => {
        const a = d.cp[k] != null ? (d.cp[k] - segStart(d, k)) / 1000 : null, o = +plan.obj[g.id] || 0
        const c = k === i ? '#fff' : a == null ? null : !hasPlan || !o ? '#30d158' : a > o + 1 ? '#ff9f0a' : '#30d158'
        return <span key={k} style={{ background: c || undefined, flex: g.type === 'rox' ? .5 : 1 }} />
      })}</div>
      <div className="sp-row sp-s11 sp-mut" style={{ marginTop: 5 }}><span>Départ</span><span>Atelier {pr.stations} / 8</span><span>Arrivée</span></div></>}
    </div>
    {est && !est.done && <div className="sp-card sp-eta">
      <div className="sp-k">ARRIVÉE ESTIMÉE</div>
      <div className="sp-row"><div className="sp-etat">{fmt(est.total)}</div><div style={{ textAlign: 'right', fontWeight: 700 }}>vers {hhmm(est.at)}<br /><span style={{ opacity: .7 }}>± {fmt(est.spread)}</span></div></div>
      <div className="sp-s11" style={{ opacity: .75 }}>{hasPlan ? 'Plan ' + fmt(est.planTotal) + ' · ' : ''}d'après le rythme depuis le départ</div>
    </div>}
    {!started && <div className="sp-card"><div className="sp-k">AVANT LE DÉPART</div><p style={{ margin: '6px 0 0' }}>Le chrono démarrera au départ. {hasPlan && !custom && <>Objectif : <b>{fmt(SEGS.reduce((a, g) => a + (+plan.obj[g.id] || 0), 0))}</b>.</>}</p></div>}
    {live(st, d) && v && <Current v={v} st={st} now={now} />}
    {st.opts.hr && <div className="sp-row" style={{ gap: 8 }}>{st.slots.map(w => { const h = st.hr[w]; const z = h ? Math.min(5, Math.max(1, h.zone || 1)) : 0
      return <div key={w} className="sp-card sp-mini" style={{ flex: 1 }}><div className="sp-s11 sp-mut"><Dot w={w} />{st.names[w]}</div>
        <div className="sp-hr" style={{ color: h ? ZONE_COLORS[z - 1] : undefined }}>{h ? h.bpm : '--'} {h && <span className="sp-s11">Z{z}</span>}</div></div> })}</div>}
  </>
}
const live = (st, d) => d.startedAt != null && !st.session.done
const Dot = ({ w }) => <span className="sp-d" style={{ background: COL[w] || '#8e8e93' }} />
function Current({ v, st, now }) {
  const r = v.rel
  const e = r ? now / 1000 - r.s / 1000 : v.seg0 ? now / 1000 - v.seg0 / 1000 : null
  const T = r ? r.T : v.segT
  const segE = v.seg0 ? now / 1000 - v.seg0 / 1000 : null
  const nw = r ? (r.w === 'A' ? 'B' : 'A') : null
  return <div className="sp-card">
    <div className="sp-row"><div className="sp-h2">{v.title}</div><div className="sp-s12 sp-mut">{(v.sub || '').split(' · ').filter(x => /relais|étape/.test(x)).join(' ')}</div></div>
    {r ? <div className="sp-row" style={{ marginTop: 8 }}><div className="sp-s13"><Dot w={r.w} /><b>{st.names[r.w] || r.w}</b>{r.amt ? ' · ' + r.amt : ' au travail'}</div><div className="sp-t">{fmt(e)}{T ? <span className="sp-mut sp-s12"> / {fmt(T)}</span> : null}</div></div>
      : e != null && <div className="sp-row" style={{ marginTop: 8 }}><div className="sp-s13 sp-mut">{v.ph === 'run' ? 'En course' : v.ph === 'rox' ? 'Roxzone' : v.rest ? 'Récupération' : 'En cours'}</div><div className="sp-t">{fmt(e)}{T ? <span className="sp-mut sp-s12"> / {fmt(T)}</span> : null}</div></div>}
    {T > 0 && e != null && <div className="sp-bar"><i style={{ width: Math.min(100, e / T * 100) + '%', background: r ? COL[r.w] : '#30d158' }} /></div>}
    <div className="sp-row sp-s12 sp-mut" style={{ marginTop: 8 }}>
      <span>{r && segE != null ? 'Atelier ' + fmt(segE) + (v.segT ? ' / ' + fmt(v.segT) : '') : v.pass && st.opts.plan ? 'Prévu ' + fmt(v.pass) : ''}</span>
      <span>{r && nw && st.names[nw] ? <>Ensuite : <span style={{ color: COL[nw] }}>{st.names[nw]}</span></> : (v.next || '')}</span>
    </div>
  </div>
}

// --------------------------------------------------------------------- Cardio
function Cardio({ st, d, series, now }) {
  const working = st.view && st.view.rel ? st.view.rel.w : null
  return <>{st.slots.map(w => {
    const h = st.hr[w], z = h ? Math.min(5, Math.max(1, h.zone || 1)) : 0, sr = series && series[w], zones = st.zones[w]
    const bpm = sr ? sr.bpm : [], avg = bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : null, max = bpm.length ? Math.max(...bpm) : null
    const zt = sr && zones ? zoneTimes(sr, zones) : null, ztTot = zt ? zt.reduce((a, b) => a + b, 0) : 0
    const rec = st.slots.length > 1 && sr ? recovery(sr, d, w) : null
    return <div className="sp-card" key={w}>
      <div className="sp-row"><div className="sp-s13"><Dot w={w} /><b>{st.names[w]}</b>{working && st.slots.length > 1 && <span className="sp-mut"> · {working === w ? 'au travail' : 'récupère'}</span>}</div><div className="sp-s11 sp-mut">{h ? 'il y a ' + Math.max(0, Math.round((now - h.at) / 1000)) + ' s' : 'pas de données'}</div></div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4 }}>
        <div className="sp-big" style={{ color: h ? ZONE_COLORS[z - 1] : undefined }}>{h ? h.bpm : '--'}</div>
        <div>{h && <div style={{ color: ZONE_COLORS[z - 1], fontWeight: 800 }}>♥ Zone {z}</div>}<div className="sp-s12 sp-mut">{h ? ZONE_LABELS[z - 1] + ' · ' : ''}{avg ? 'moy. ' + avg + ' · max ' + max : ''}</div></div>
      </div>
      {bpm.length > 2 && <Spark sr={sr} color={COL[w]} line={zones ? zones[4] : null} />}
      {zt && ztTot > 60 && <><div className="sp-zbar">{zt.map((x, k) => x > 0 && <span key={k} style={{ flex: x, background: ZONE_COLORS[k] }} />)}</div>
        <div className="sp-row sp-s11 sp-mut" style={{ marginTop: 4 }}>{zt.map((x, k) => x >= 30 && <span key={k}>Z{k + 1} {Math.round(x / 60)}'</span>)}</div></>}
      {rec != null && <div className="sp-s12" style={{ marginTop: 8 }}>Récupération pendant les relais : <b>{rec > 0 ? '+' : ''}{rec} bpm</b> <span className="sp-mut">en 30 s</span></div>}
    </div>
  })}
  {!series && <p className="sp-mut sp-s12" style={{ textAlign: 'center' }}>La courbe s'affiche dès que la montre envoie le cardio.</p>}
  </>
}
function Spark({ sr, color, line }) {
  const t = sr.t, b = sr.bpm, W = 300, H = 64
  const lo = Math.min(...b) - 5, hi = Math.max(...b, line || 0) + 5, t0 = t[0], t1 = t[t.length - 1] || 1
  const X = x => (x - t0) / Math.max(1, t1 - t0) * W, Y = y => H - (y - lo) / Math.max(1, hi - lo) * H
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: H, marginTop: 6 }}>
    {line && <line x1="0" x2={W} y1={Y(line)} y2={Y(line)} stroke="#ff453a" strokeDasharray="3 4" opacity=".5" />}
    <polyline fill="none" stroke={color} strokeWidth="2" points={t.map((x, k) => X(x).toFixed(1) + ',' + Y(b[k]).toFixed(1)).join(' ')} />
  </svg>
}

// --------------------------------------------------------------------- Temps
function Temps({ d, plan, hasPlan, est, names }) {
  const { rows, rox, roxDiff } = splitRows(d, plan, est)
  const w = workShare(d), pace = runPace(d), i = nextIdx(d)
  const shown = rows.filter(r => r.done || r.cur || (i >= 0 && r.i > i && r.i <= i + 4) || i < 0)
  return <>
    <div className="sp-card" style={{ padding: '6px 12px' }}>
      <table className="sp-tab"><thead><tr><td>Segment</td><td>Réel</td>{hasPlan && <td>Plan</td>}{hasPlan && <td>Écart</td>}<td>Cumul</td></tr></thead><tbody>
        {shown.map(r => <tr key={r.id} className={r.cur ? 'sp-cur' : r.done ? '' : 'sp-fut'}>
          <td>{r.type === 'st' ? <b>{r.label}</b> : r.label}{r.kmh ? <span className="sp-mut sp-s11"> {String(r.kmh).replace('.', ',')}</span> : null}{r.cur && <span className="o sp-s11"> ● en cours</span>}</td>
          <td>{r.t != null ? fmt(r.t) : '—'}</td>
          {hasPlan && <td className="sp-mut">{r.plan ? fmt(r.plan) : '—'}</td>}
          {hasPlan && <td className={r.diff == null ? 'sp-mut' : r.diff > 0.5 ? 'o' : 'g'}>{r.diff == null ? '' : fd(r.diff)}</td>}
          <td>{r.cum != null ? fmt(r.cum) : r.est != null ? '≈ ' + fmt(r.est) : ''}</td>
        </tr>)}
      </tbody></table>
      <div className="sp-s11 sp-mut" style={{ margin: '6px 0 4px' }}>Vitesse de course en km/h (distance du plan)</div>
    </div>
    <div className="sp-row" style={{ gap: 8 }}>
      <div className="sp-card sp-mini" style={{ flex: 1 }}><div className="sp-s11 sp-mut">Roxzone</div><b>{fmt(rox)}</b>{hasPlan && roxDiff != null && <div className={'sp-s12 ' + (roxDiff > 0.5 ? 'o' : 'g')}>{fd(roxDiff)}</div>}</div>
      <div className="sp-card sp-mini" style={{ flex: 1 }}><div className="sp-s11 sp-mut">Course moy.</div><b>{pace ? fmt(pace) + '/km' : '—'}</b></div>
      <div className="sp-card sp-mini" style={{ flex: 1 }}><div className="sp-s11 sp-mut">Relais</div><b>{w.relays}</b> <span className="sp-mut sp-s12">faits</span></div>
    </div>
    {w.pA != null && <div className="sp-card"><b className="sp-s13">Répartition du travail en atelier</b>
      <div className="sp-zbar" style={{ height: 8 }}><span style={{ flex: w.pA, background: COL.A }} /><span style={{ flex: w.pB, background: COL.B }} /></div>
      <div className="sp-row sp-s11 sp-mut" style={{ marginTop: 4 }}><span>{names.A || 'A'} {w.pA} %</span><span>{names.B || 'B'} {w.pB} %</span></div></div>}
  </>
}

// --------------------------------------------------------------------- Encourager
function NameSheet({ name, onSave, onClose }) {
  const [v, setV] = useState(name || '')
  return <SheetBox title="Votre prénom" onClose={onClose}>
    <p className="sp-mut sp-s13" style={{ marginTop: 0 }}>Affiché avec vos encouragements et vos messages. Pas besoin de compte.</p>
    <input className="sp-in" autoFocus maxLength={24} value={v} onChange={e => setV(e.target.value)} placeholder="Ex. Marine" />
    <button className="sp-cta" disabled={!v.trim()} onClick={() => onSave(v.trim())}>Continuer</button>
  </SheetBox>
}
function EncSheet({ token, viewer, name, st, onClose, onSent, rename }) {
  const duo = st.slots.length > 1
  const [to, setTo] = useState(duo ? 'AB' : 'A'), [txt, setTxt] = useState(''), [busy, setBusy] = useState(false), [e, setE] = useState('')
  const add = x => setTxt(t => nchars(t + x) <= ENC_MAX ? t + x : t)
  async function send() {
    setBusy(true); setE('')
    try { await call('post', { token, viewer, name, kind: 'enc', body: txt.trim(), to }); onSent(); onClose() } catch (x) { setE(x.message) } finally { setBusy(false) }
  }
  const last = st.mine && st.mine[0]
  const seenTxt = m => { const L = Object.entries(m.shown || {}); return L.length ? 'vu par ' + L.map(([w, t]) => st.names[w] + ' à ' + hhmm(Date.parse(t))).join(', ') : 'en attente du bon moment…' }
  return <SheetBox title="Encourager" onClose={onClose}>
    <p className="sp-mut sp-s12" style={{ marginTop: 0 }}>Affiché sur la montre seulement en course ou pendant une pause, jamais pendant l'effort.</p>
    {duo && <div className="sp-chips">{[['AB', 'Les deux'], ['A', st.names.A], ['B', st.names.B]].map(([k, l]) => <button key={k} className={to === k ? 'on' : ''} onClick={() => setTo(k)}>{k !== 'AB' && <Dot w={k} />}{l}</button>)}</div>}
    <input className="sp-in" value={txt} onChange={x => { if (nchars(x.target.value) <= ENC_MAX) setTxt(x.target.value) }} placeholder="Un petit mot…" />
    <div className="sp-row sp-s11 sp-mut" style={{ margin: '4px 2px 10px' }}><span>Signé <b style={{ color: '#fff' }}>{name}</b> · <a onClick={rename}>modifier</a></span><span>{nchars(txt)} / {ENC_MAX}</span></div>
    <div className="sp-emo">{EMOJIS.map(x => <button key={x} onClick={() => add(x)}>{x}</button>)}</div>
    <div className="sp-chips">{PRESETS.map(x => <button key={x} onClick={() => setTxt(x)}>{x}</button>)}</div>
    {e && <p className="sp-err">{e}</p>}
    <button className="sp-cta" disabled={busy || !txt.trim()} onClick={send}>{busy ? 'Envoi…' : 'Envoyer 💪'}</button>
    {last && <p className="sp-mut sp-s11" style={{ textAlign: 'center', marginBottom: 0 }}>Votre dernier : « {last.body} » · {seenTxt(last)}</p>}
  </SheetBox>
}
function SheetBox({ title, onClose, children }) {
  return <div className="sp-sheet-bg" onClick={onClose}><div className="sp-sheet" onClick={e => e.stopPropagation()}>
    <div className="sp-grab" /><div className="sp-row"><div className="sp-h2">{title}</div><button className="sp-x" onClick={onClose}>✕</button></div>{children}</div></div>
}

// --------------------------------------------------------------------- Tchat
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file
  const img = await createImageBitmap(file).catch(() => null)
  if (!img) return file
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82))
  return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file
}
const videoDuration = file => new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); res(v.duration) }; v.onerror = () => res(null); v.src = URL.createObjectURL(file) })

function Chat({ token, viewer, name, needName, chat, onSent, setToast }) {
  const [txt, setTxt] = useState(''), [busy, setBusy] = useState(null)
  const end = useRef(null), fileRef = useRef(null)
  useEffect(() => { end.current && end.current.scrollIntoView({ block: 'end' }) }, [chat.length])
  async function send(media) {
    if (!name) return needName()
    const body = txt.trim()
    if (!body && !media) return
    try { await call('post', { token, viewer, name, kind: 'chat', body, media }); setTxt(''); onSent() } catch (e) { setToast(e.message) }
  }
  async function pick(e) {
    let f = e.target.files && e.target.files[0]; e.target.value = ''
    if (!f) return
    if (!name) return needName()
    const isVid = f.type.startsWith('video/')
    if (isVid) { const dur = await videoDuration(f); if (dur && dur > 61) return setToast('Vidéo de 60 s maximum') }
    else f = await shrinkImage(f)
    if (f.size > 50 * 1024 * 1024) return setToast('Fichier trop lourd (50 Mo maximum)')
    const ext = (f.type === 'image/jpeg' ? 'jpg' : (f.name.split('.').pop() || '').toLowerCase()) || (isVid ? 'mp4' : 'jpg')
    setBusy(isVid ? 'Envoi de la vidéo…' : 'Envoi de la photo…')
    try {
      const u = await call('upload', { token, viewer, name, ext, size: f.size })
      const { error } = await sbClient().storage.from('spectate').uploadToSignedUrl(u.path, u.token, f, { contentType: f.type || undefined })
      if (error) throw new Error(error.message)
      await send(u.path)
    } catch (x) { setToast('Envoi impossible : ' + x.message) } finally { setBusy(null) }
  }
  return <div className="sp-chat">
    <p className="sp-mut sp-s11" style={{ textAlign: 'center' }}>Visible par les spectateurs uniquement · les athlètes le verront après la course</p>
    <div className="sp-msgs">
      {chat.length === 0 && <p className="sp-mut sp-s13" style={{ textAlign: 'center', marginTop: 30 }}>Soyez le premier à écrire 👋</p>}
      {chat.map((m, k) => <div key={m.id} className={'sp-m' + (m.me ? ' me' : '')}>
        {(k === 0 || chat[k - 1].name !== m.name || chat[k - 1].me !== m.me) && <div className={'sp-who' + (m.me ? ' me' : '')}>{m.me ? m.name + ' (vous)' : m.name}{m.seg ? <span> · {m.seg}{m.race_s != null ? ' ' + fmt(m.race_s) : ''}</span> : null}</div>}
        <div className="sp-mrow">{!m.me && <span className="sp-av" style={{ background: avColor(m.name) }}>{(m.name || '?')[0].toUpperCase()}</span>}
          <div>{m.media && (m.media_type === 'video' ? <video className="sp-media" src={m.media} controls playsInline preload="metadata" /> : <img className="sp-media" src={m.media} alt="" loading="lazy" onClick={() => window.open(m.media, '_blank')} />)}
            {m.body && <div className="sp-bub">{m.body}</div>}</div></div>
      </div>)}
      <div ref={end} />
    </div>
    {busy && <p className="sp-mut sp-s12" style={{ textAlign: 'center' }}>{busy}</p>}
    <div className="sp-compose">
      <button className="sp-icon" onClick={() => name ? fileRef.current.click() : needName()} disabled={!!busy}>📷</button>
      <input type="file" accept="image/*,video/*" ref={fileRef} style={{ display: 'none' }} onChange={pick} />
      <input className="sp-in" value={txt} maxLength={CHAT_MAX} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send() }} placeholder="Message…" />
      <button className="sp-icon send" onClick={() => send()}>↑</button>
    </div>
  </div>
}
const avColor = n => ['#30d158', '#bf5af2', '#ff375f', '#64d2ff', '#ffd60a', '#ff9f0a'][[...String(n || '')].reduce((a, c) => a + c.codePointAt(0), 0) % 6]
