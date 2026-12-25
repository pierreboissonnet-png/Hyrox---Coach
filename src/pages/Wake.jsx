// Moi › Sommeil › Réveil (version 2.2) : jours au choix, heure par jour, sommeil léger (montre), clairon, phrase du coach.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { Page, Sec, List, Switch, Icon, useToast, useLoad } from '../ui.jsx'
import { alarmOf, nextAlarms, alarmPhrase, alarmTitle, DAY_LETTERS, DAY_NAMES, bedtimeFor } from '../lib/alarm.js'
import { alarmStatus, alarmAuthorize, alarmPreview, alarmSchedule, isIOS } from '../lib/native.js'
import { toneOf, say, TONES } from '../lib/tone.js'
import { upcoming } from './common.js'
import { useTodayPlan } from './Plan.jsx'

const sel = { background: 'var(--fill)', border: 0, borderRadius: 8, padding: '6px 8px', font: 'inherit', color: 'var(--ink)' }

export default function WakePage() {
  const { settings, setSettings, profile, races } = useApp(), toast = useToast()
  const cfg = alarmOf(settings), set = p => setSettings({ alarm: { ...cfg, ...p } })
  const st = useLoad(() => alarmStatus(), [])
  const tp = useTodayPlan(), tone = toneOf(profile)
  const N = nextAlarms(cfg, 1), next = N[0]
  const [per, setPer] = useState(() => new Set(Object.values(cfg.days).filter(Boolean)).size > 1)
  const days = useMemo(() => tp ? [...tp.week.days, ...((tp.weekNext && tp.weekNext.days) || [])] : [], [tp && tp.week])
  const preview = next ? alarmPhrase(next, { days, race: upcoming(races)[0], tone }) : null
  const common = Object.values(cfg.days).find(Boolean) || '06:45'
  function toggleDay(i) { set({ days: { ...cfg.days, [i]: cfg.days[i] ? null : common } }) }
  function setAll(hm) { const d = {}; Object.keys(cfg.days).forEach(k => { d[k] = cfg.days[k] ? hm : null }); set({ days: d }) }
  async function turn(on) {
    if (on && isIOS()) { try { const r = await alarmAuthorize(); if (r && r.authorized === false) toast('Autorisez les alarmes pour Hyrox Coach dans Réglages › Hyrox Coach') } catch (e) { toast(e.message) } }
    set({ on })
    // Désactivé : on annule tout de suite les sonneries déjà envoyées à l'iPhone et à la montre (sans attendre l'accueil)
    if (!on) alarmSchedule([], true).then(() => st.reload && st.reload()).catch(() => {})
  }
  async function listen() {
    if (!preview) return
    const snd = cfg.sound === 'auto' ? (['sergent', 'exigeant'].includes(tone) ? 'clairon' : 'doux') : cfg.sound
    try { if (await alarmPreview({ phrase: cfg.phrase ? preview : '', sound: snd, voice: cfg.voice })) return } catch (e) { toast(e.message) }
    // Web : le son puis la phrase (voix du navigateur). Sur iPhone, la voix doit être « débloquée » pendant le toucher,
    // sinon elle reste muette une fois le son terminé (signalement 103)
    try { if (cfg.phrase && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) } } catch {}
    try { const au = new Audio('/sounds/hx-' + (cfg.sound === 'doux' || (cfg.sound === 'auto' && !['sergent', 'exigeant'].includes(tone)) ? 'doux' : 'clairon') + '.wav'); au.onended = () => cfg.phrase && say(preview); await au.play() } catch { say(preview) }
  }
  const s = st.data || {}
  return <Page back="#/moi/sante?t=sommeil" title="Réveil" subtitle="Sonne même en silencieux ou en Concentration (app iPhone, iOS 26).">
    <div className="card" style={{ background: '#11151c', color: '#fff', borderRadius: 22, display: 'flex', alignItems: 'center', gap: 12, marginTop: 0 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', color: '#ffb340' }}>{cfg.on && next ? (next.iso === new Date(Date.now() + 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) ? 'DEMAIN · ' : '') + DAY_NAMES[next.wd].toUpperCase() : 'RÉVEIL DÉSACTIVÉ'}</div>
        <div className="num" style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>{cfg.on && next ? next.hm.replace(':', ':') : '—'}</div>
        {cfg.on && next && <div className="small" style={{ color: '#b7bfcc', marginTop: 4 }}>{cfg.smart ? 'Montre : sommeil léger dès ' + (() => { const d = new Date(next.date.getTime() - cfg.window * 6e4); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') })() + ' · ' : ''}coucher conseillé {bedtimeFor(next, settings.sleepTarget || 480)}</div>}
      </div>
      <Switch checked={cfg.on} onChange={turn} label="Réveil" />
    </div>
    {isIOS() && s.available === false && <div className="note small">Le réveil a besoin d’iOS 26 sur l’iPhone ({s.reason || 'non disponible'}). Les réglages sont gardés.</div>}
    {!isIOS() && <div className="note small">Le réveil sonne avec l’app iPhone (iOS 26). Ici, vous pouvez préparer vos réglages.</div>}
    {isIOS() && s.os && <div className="tiny muted" style={{ margin: '0 4px 8px' }}>iOS {s.os}{s.available ? ' · ' + (s.scheduled || 0) + ' sonnerie' + (s.scheduled > 1 ? 's' : '') + ' programmée' + (s.scheduled > 1 ? 's' : '') + ' sur l’iPhone' : ''}</div>}
    {isIOS() && s.available && !cfg.on && s.scheduled > 0 && <button className="btn tinted block" style={{ marginBottom: 10 }} onClick={() => alarmSchedule([], true).then(() => { st.reload && st.reload(); toast('Sonneries annulées') }).catch(e => toast(e.message || 'Erreur'))}>Annuler les {s.scheduled} sonneries restantes</button>}
    {isIOS() && s.available && s.authorized === false && <button className="btn tinted block" onClick={() => turn(true)}>Autoriser les alarmes</button>}
    <Sec title="Jours">
      <div className="glass card">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>{DAY_LETTERS.map((l, i) => <button key={i} onClick={() => toggleDay(i)} aria-pressed={!!cfg.days[i]} aria-label={DAY_NAMES[i]} style={{ width: 38, height: 38, borderRadius: 19, border: 0, fontWeight: 700, background: cfg.days[i] ? '#ff9f0a' : 'var(--fill)', color: cfg.days[i] ? '#1a1205' : 'var(--ink)', cursor: 'pointer' }}>{l}</button>)}</div>
        {!per ? <div className="row-gap" style={{ marginTop: 10 }}><span className="small" style={{ flex: 1 }}>Heure</span><input type="time" value={common} onChange={e => e.target.value && setAll(e.target.value)} style={sel} aria-label="Heure du réveil" /></div>
          : DAY_NAMES.map((n, i) => cfg.days[i] && <div key={i} className="row-gap" style={{ marginTop: 8 }}><span className="small" style={{ flex: 1, textTransform: 'capitalize' }}>{n}</span><input type="time" value={cfg.days[i]} onChange={e => e.target.value && set({ days: { ...cfg.days, [i]: e.target.value } })} style={sel} aria-label={'Heure du ' + n} /></div>)}
        <button className="btn plain small" style={{ marginTop: 6, padding: 0 }} onClick={() => { if (per) setAll(common); setPer(!per) }}>{per ? 'Même heure tous les jours' : 'Une heure différente selon le jour'}</button>
      </div>
    </Sec>
    <Sec title="Sonnerie">
      <List>
        <label className="row" style={{ cursor: 'pointer' }}><span className="label"><span className="t">Réveil en sommeil léger (montre)</span><span className="s">La montre vibre au meilleur moment des {cfg.window} min avant l’heure</span></span><Switch checked={cfg.smart} onChange={v => set({ smart: v })} label="Sommeil léger" /></label>
        <div className="row"><span className="label"><span className="t">Son</span></span><select value={cfg.sound} onChange={e => set({ sound: e.target.value })} style={sel}><option value="clairon">Clairon</option><option value="doux">Doux</option><option value="auto">Selon le ton du coach</option></select></div>
        <label className="row" style={{ cursor: 'pointer' }}><span className="label"><span className="t">Phrase du coach</span><span className="s">Dite après la sonnerie</span></span><Switch checked={cfg.phrase} onChange={v => set({ phrase: v })} label="Phrase du coach" /></label>
        {cfg.phrase && <div className="row"><span className="label"><span className="t">Voix</span></span><select value={cfg.voice} onChange={e => set({ voice: e.target.value })} style={sel}><option value="thomas">Thomas (française)</option><option value="amelie">Amélie (française)</option></select></div>}
      </List>
    </Sec>
    {preview && <div className="card" style={{ background: '#fff4e5', color: '#11151c', borderRadius: 18 }}>
      <div className="tiny" style={{ fontWeight: 700, color: '#a35a00' }}>APERÇU · {(TONES.find(t => t.id === tone) || {}).label.toUpperCase()}</div>
      <div style={{ fontWeight: 700, margin: '4px 0' }}>{alarmTitle(tone)}</div>
      <div className="small">« {preview} »</div>
      <button className="btn small" style={{ marginTop: 8, background: '#ff9f0a', color: '#1a1205' }} onClick={listen}><Icon name="play" size={14} />Écouter</button>
    </div>}
    <p className="foot">Ton choisi dans Moi › Ton du coach. Nuit courte ou forme « Fatigue » : la phrase passe en version douce, même en sergent-chef. La phrase est préparée la veille au soir, à l’ouverture de l’app.</p>
  </Page>
}
