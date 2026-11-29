// Plan de relais d'un atelier, saisi relais par relais : qui, combien (mètres ou reps) ; pour les ergos, durée et allure.
import { STATION, fmt } from './hyrox.js'

export const ERG = ['ski', 'row']
export const isErg = id => ERG.includes(id)
const r1 = v => Math.round(v * 10) / 10
/** Allure /500 m par défaut (secondes) : d'après les stats de l'athlète (temps sur 1000 m), sinon repère selon le sexe */
export function paceOf(stats, id, sex) {
  const t = stats && stats.st && stats.st[id]; if (t > 0) return Math.round(t / 2)
  return id === 'ski' ? (sex === 'F' ? 140 : 125) : (sex === 'F' ? 132 : 118)
}
export const distOf = (dur, pace) => dur > 0 && pace > 0 ? Math.round(dur * 500 / pace) : 0
/** Lignes éditables à partir du plan enregistré (convertit les anciennes tranches en secondes pour les ergos) */
export function rowsOf(st, id, paces = {}) {
  const T = [...((st && st.t) || [])].sort((x, y) => x.a - y.a)
  if (!T.length) return []
  if (isErg(id) && st.u === 's') return T.map(r => { const dur = r.b - r.a, pace = paces[r.w] || 130; return { w: r.w, dur, pace, q: distOf(dur, pace), n: r.n || '' } })
  if (st.u === 's') { const tot = STATION[id].tot, k = tot / (st.tot || 1); return T.map(r => ({ w: r.w, q: Math.round((r.b - r.a) * k), n: r.n || '' })) }
  return T.map(r => ({ w: r.w, q: r1(r.b - r.a), dur: r.dur ?? null, pace: r.pace ?? null, jumps: r.jumps ?? null, n: r.n || '' }))
}
/** Plan enregistré à partir des lignes : unité naturelle de l'atelier, tranches cumulées */
export function stratOf(rows, id, prev = {}) {
  let c = 0
  const t = rows.map(r => { const q = isErg(id) ? +r.q || distOf(+r.dur, +r.pace) || 0 : +r.q || 0; const x = { a: c, b: c + q, w: r.w, n: r.n || '' }; c += q
    if (isErg(id)) { x.dur = +r.dur || null; x.pace = +r.pace || null } if (id === 'burp' && r.jumps) x.jumps = +r.jumps; return x })
  return { ...prev, u: STATION[id].u, tot: STATION[id].tot, t }
}
/** Relais d'ergo modifié : mètres saisis → durée déduite de l'allure ; durée ou allure saisie → mètres recalculés */
export function ergUpdate(row, patch, defPace = 130) {
  const r = { ...row, ...patch }, pace = +r.pace || defPace, durOf = q => q > 0 ? Math.round(q * pace / 500) : null
  if ('q' in patch) { r.pace = pace; r.dur = durOf(+r.q) }
  // Objectif d'ergo = une distance à une allure : changer l'allure garde la distance et recalcule la durée
  else if ('pace' in patch) { r.pace = pace; if (+r.q > 0) r.dur = durOf(+r.q); else if (+r.dur > 0) r.q = distOf(+r.dur, pace) }
  else if ('dur' in patch && +r.dur > 0) { r.pace = pace; r.q = distOf(+r.dur, pace) }
  return r
}
/** Lignes d'ergo sans durée (plan saisi en mètres) : durée estimée d'après l'allure */
export const withDur = (rows, paces = {}) => rows.map(r => +r.q > 0 && !(+r.dur > 0) ? ergUpdate(r, { q: +r.q }, paces[r.w] || 130) : r)
export const doneQty = rows => rows.reduce((a, r) => a + (+r.q || 0), 0)
/** Temps de l'atelier selon le plan (ergos : somme des durées + changements) */
export function ergTime(rows, trans = 0) { const d = rows.reduce((a, r) => a + (+r.dur || 0), 0); return d ? Math.round(d + trans * Math.max(0, rows.length - 1)) : null }
/** Temps estimé pour couvrir la distance du plan avec les allures données (actuelles ou jour J) */
export function ergEstimate(rows, paces, trans = 0, f = 1) {
  const L = rows.filter(r => +r.q > 0); if (!L.length) return null
  return Math.round(L.reduce((a, r) => a + r.q * (paces[r.w] || 130) * f / 500, 0) + trans * Math.max(0, L.length - 1))
}
/** Progrès réaliste d'ici la course : 0,3 % par semaine, plafonné à 3 % */
export const gainBy = weeks => Math.min(0.03, 0.003 * Math.max(0, weeks || 0))
export const fmtPace = p => p ? fmt(p) + '/500 m' : '—'
