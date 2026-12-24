// Classements entre amis (version 2.2) : records calculés à partir de mes séances, publiés pour mes amis.
import { SEGS, STATIONS } from './hyrox.js'
import { normData, split } from './session.js'
import { isCustom, customSummary, isPlanned } from './custom.js'

export const REC_KEYS = [['hyrox:total', 'Hyrox complet'], ['run:1km', 'Meilleur km (en course Hyrox)'], ...STATIONS.map(s => ['st:' + s.id, s.label])]
const durOf = s => isCustom(s) ? customSummary(s).total || 0 : (() => { const cp = normData(s.data).cp.filter(v => v != null); return cp.length ? cp[cp.length - 1] / 1000 : 0 })()

/** Records (meilleurs temps, en secondes) et activité du mois de l'athlète uid */
export function myRecords(sessions, uid, now = new Date()) {
  const R = {}, put = (k, v, info) => { if (v > 0 && (R[k] == null || v < R[k].value)) R[k] = { key: k, value: Math.round(v), info } }
  const mine = sessions.filter(s => Object.values(s.athletes || {}).includes(uid))
  for (const s of mine.filter(s => !isCustom(s))) {
    const d = normData(s.data), duo = !!(s.athletes && s.athletes.B), info = (duo ? 'en duo · ' : '') + s.session_date
    if ((d.runKm || 1) !== 1) continue
    SEGS.forEach((g, i) => { const v = split(d, i); if (v == null) return
      if (g.type === 'st') put('st:' + g.id, v, info); if (g.type === 'run') put('run:1km', v, info) })
    if (d.cp.every(v => v != null)) put('hyrox:total', d.cp[d.cp.length - 1] / 1000, info)
  }
  const m = now.toISOString().slice(0, 7), month = mine.filter(s => s.session_date.startsWith(m) && !isPlanned(s) && (isCustom(s) ? customSummary(s).done > 0 : normData(s.data).cp.some(v => v != null)))
  const rows = Object.values(R)
  rows.push({ key: 'mois:' + m + ':n', value: month.length, info: '' }, { key: 'mois:' + m + ':min', value: Math.round(month.reduce((a, s) => a + durOf(s), 0) / 60), info: '' })
  return rows
}
