// Social › Classements (version 2.2) : activité du mois et records par atelier, entre amis.
import React, { useEffect, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, List, Seg, Empty, useLoad } from '../ui.jsx'
import { fmt } from '../lib/hyrox.js'
import { myRecords, REC_KEYS } from '../lib/records.js'
import { Avatar } from './Social.jsx'

export default function Board() {
  const { sessions, profile } = useApp()
  const m = new Date().toISOString().slice(0, 7)
  const [tab, setTab] = useState('mois'), [key, setKey] = useState('hyrox:total'), [err, setErr] = useState('')
  const friends = useLoad(() => api.friends.list().catch(() => []), [])
  const [rows, setRows] = useState(null)
  useEffect(() => { let off = false
    ;(async () => {
      try { await api.records.publish(myRecords(sessions, profile.id)) } catch (e) { if (/records|relation|schema/i.test(e.message)) { setErr('Les classements arrivent avec la mise à jour du serveur (script v2-2.sql).'); return } }
      try { const r = await api.records.board(['mois:' + m + ':n', 'mois:' + m + ':min', ...REC_KEYS.map(k => k[0])]); if (!off) setRows(r) } catch (e) { if (!off) setErr(e.message) }
    })()
    return () => { off = true } }, [sessions.length])
  const nameOf = u => u === profile.id ? (profile.display_name || 'Moi') + ' (moi)' : ((friends.data || []).find(f => f.id === u) || {}).display_name || 'Ami'
  const list = k => (rows || []).filter(r => r.key === k)
  const L = tab === 'mois' ? list('mois:' + m + ':n').map(r => ({ ...r, min: (list('mois:' + m + ':min').find(x => x.user_id === r.user_id) || {}).value || 0 })).sort((a, b) => b.value - a.value || b.min - a.min)
    : list(key).sort((a, b) => a.value - b.value)
  const medal = i => ['🥇', '🥈', '🥉'][i] || String(i + 1)
  return <Page back="#/social" title="Classements" subtitle="Entre amis : activité du mois et records par atelier">
    <Seg value={tab} onChange={setTab} options={[['mois', 'Ce mois-ci'], ['records', 'Records']]} />
    {tab === 'records' && <select value={key} onChange={e => setKey(e.target.value)} aria-label="Record" style={{ width: '100%', margin: '10px 0', background: 'var(--fill)', border: 0, borderRadius: 10, padding: '10px 12px', font: 'inherit', color: 'var(--ink)' }}>{REC_KEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
    {err ? <div className="glass card small muted">{err}</div> : !rows ? <p className="muted small">Chargement…</p>
      : L.length ? <List>{L.map((r, i) => <div className="row" key={r.user_id} style={{ gap: 10, background: r.user_id === profile.id ? 'rgba(10,132,255,.08)' : undefined }}>
          <b style={{ width: 28, textAlign: 'center' }}>{medal(i)}</b><Avatar name={nameOf(r.user_id)} size={32} />
          <span className="label"><span className="t">{nameOf(r.user_id)}</span>{r.info && <span className="s">{r.info}</span>}</span>
          <b className="num">{tab === 'mois' ? r.value + ' séance' + (r.value > 1 ? 's' : '') + (r.min ? ' · ' + Math.floor(r.min / 60) + ' h ' + String(r.min % 60).padStart(2, '0') : '') : fmt(r.value)}</b></div>)}</List>
      : <div className="glass card"><Empty icon="chart">Pas encore de données. Vos amis apparaissent dès qu’ils ouvrent l’app après la mise à jour.</Empty></div>}
    <p className="foot">Chacun publie seulement ses records et son nombre de séances, visibles par ses amis. Records Hyrox pris sur les séances au format officiel (courses de 1 km).</p>
  </Page>
}
