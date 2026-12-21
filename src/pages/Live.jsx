// Séance en direct : lien avec l'Apple Watch des athlètes et la Live Activity de l'iPhone.
import React, { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { applyTap, ZONE_COLORS, ZONE_LABELS } from '../lib/live.js'
import { liveActivity } from '../lib/native.js'
import { logError } from '../lib/bugs.js'

/**
 * Publie l'écran montre de la séance, applique les boutons touchés sur la montre
 * et renvoie la FC en direct de chaque athlète : { [user_id]: { bpm, zone, at } }.
 * cur = { view, run } (voir lib/live.js), d = données de séance, commit = enregistrement du chrono.
 */
export function useWatchLink(s, cur, d, commit, me) {
  const ref = useRef({}); ref.current = { cur, d, commit }
  const [hr, setHr] = useState({})
  const off = useRef(false), last = useRef(''), seen = useRef(new Set())
  const sid = s && s.id

  // 1. Écran montre : publié à chaque changement (et toutes les 60 s pour signaler que le chrono est ouvert)
  const key = cur ? JSON.stringify(cur.view) : ''
  useEffect(() => {
    if (!sid || !cur || api.demo || off.current) return
    // Table absente (script SQL pas encore lancé) : on s'arrête sans bruit ; tout autre refus est signalé
    const push = () => api.live.publish(sid, cur.view, me && me.id).catch(e => { if (/does not exist|schema cache/i.test(e.message)) off.current = true; else { off.current = true; logError('montre (écran) : ' + e.message) } })
    const h = setTimeout(() => { if (last.current !== key) { last.current = key; push() } }, 40)
    const iv = setInterval(push, 60e3)
    return () => { clearTimeout(h); clearInterval(iv) }
  }, [sid, key])

  // 2. Live Activity (écran verrouillé, Dynamic Island) sur l'iPhone qui affiche le chrono
  const myHr = me && hr[me.id]
  useEffect(() => { if (sid && cur) liveActivity(sid, s.name, cur.view, myHr ? myHr.bpm : null, myHr ? myHr.zone : null) }, [sid, key, myHr && myHr.bpm])

  // 3. Boutons de la montre et FC en direct
  useEffect(() => {
    if (!sid || api.demo) return
    let alive = true
    async function onTap(row) {
      if (!alive || row.done_by || seen.current.has(row.id)) return
      seen.current.add(row.id)
      const { cur: c, d: dd, commit: cm } = ref.current
      if (!c || !applyTap(c, dd, row.action, Number(row.at_ms), row.user_id)) return   // écran déjà dépassé (tap en double ou trop tardif)
      try {
        if (!(await api.live.claim(row.id, me.id))) return  // déjà appliqué par un autre téléphone
        const { cur: c2, d: d2, commit: cm2 } = ref.current
        const nd = applyTap(c2, d2, row.action, Number(row.at_ms), row.user_id)
        if (nd) cm2(nd)
      } catch (e) { logError('montre (tap) : ' + e.message) }
    }
    const onHr = r => setHr(h => ({ ...h, [r.user_id]: { bpm: r.bpm, zone: r.zone, at: Date.parse(r.at) } }))
    api.live.hr(sid).then(L => alive && (L || []).forEach(onHr)).catch(() => {})
    api.live.pendingTaps(sid).then(L => (L || []).forEach(onTap)).catch(() => {})
    const unsub = api.live.subscribe(sid, onTap, onHr)
    return () => { alive = false; unsub() }
  }, [sid])
  return hr
}

/** FC en direct des athlètes (pastilles colorées par zone) */
export function LiveHR({ s, hr, who }) {
  const [, tick] = useState(0)
  useEffect(() => { const h = setInterval(() => tick(x => x + 1), 3000); return () => clearInterval(h) }, [])
  const slots = ['A', 'B', 'C', 'D'].filter(w => s.athletes && s.athletes[w])
  const items = slots.map(w => ({ w, h: hr[s.athletes[w]] })).filter(x => x.h && Date.now() - x.h.at < 30e3)
  if (!items.length) return null
  return <div className="row-gap" style={{ justifyContent: 'center', margin: '6px 0 10px' }}>
    {items.map(({ w, h }) => { const z = Math.min(5, Math.max(1, h.zone || 1)), col = ZONE_COLORS[z - 1], stale = Date.now() - h.at > 10e3
      return <span key={w} className="badge" style={{ background: col + '22', color: col, fontWeight: 700, opacity: stale ? .55 : 1, padding: '6px 10px', fontSize: 14 }}>
        <span className={w === 'A' ? 'dotA' : 'dotB'} />{who(w)} <span className="num" style={{ fontSize: 17 }}>♥ {h.bpm}</span> Z{z} · {ZONE_LABELS[z - 1]}
      </span> })}
  </div>
}
