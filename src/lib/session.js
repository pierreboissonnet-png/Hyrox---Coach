// Logique de séance : pointage, splits, relais. Fonctions pures sur l'objet `data` d'une séance.
import { SEGS, N, STATION, planRelays, workObjective } from './hyrox.js'

export function emptyData(runKm = 1) {
  const relays = {}; SEGS.forEach(g => { if (g.type === 'st') relays[g.id] = [] })
  return { startedAt: null, cp: Array(N).fill(null), relays, runs: {}, units: {}, runKm, note: '' }
}
export function normData(d) {
  const e = emptyData(d && d.runKm)
  d = d || {}
  const cp = Array.from({ length: N }, (_, i) => (d.cp && d.cp[i] != null) ? d.cp[i] : null)
  const relays = { ...e.relays }; Object.keys(relays).forEach(k => { relays[k] = ((d.relays || {})[k] || []).map(r => ({ ...r })) })
  return { ...e, ...d, cp, relays, runs: { ...(d.runs || {}) }, units: { ...(d.units || {}) } }
}

export const nextIdx = d => d.cp.findIndex(v => v == null)
export const segStart = (d, i) => i === 0 ? 0 : d.cp[i - 1]
export function split(d, i) { const a = segStart(d, i), e = d.cp[i]; return (e == null || a == null) ? null : (e - a) / 1000 }
export const relDur = r => (r.s == null || r.e == null) ? null : (r.e - r.s) / 1000
export function endMs(d) {
  let m = 0
  d.cp.forEach(v => { if (v != null) m = Math.max(m, v) })
  Object.values(d.relays || {}).forEach(rs => rs.forEach(r => { if (r.e != null) m = Math.max(m, r.e); if (r.s != null) m = Math.max(m, r.s) }))
  return m
}
export function objCum(plan, i) { let t = 0; for (let k = 0; k <= i; k++) t += plan.obj[SEGS[k].id] || 0; return t }

// Distances de course (km) : par course, et par athlète si l'un n'a pas tout couru
/** Quantité réellement faite sur un atelier (ex. SkiErg 800 m au lieu de 1000) et fraction du format officiel */
export const qtyOf = (d, id) => (d.qty && +d.qty[id] > 0) ? +d.qty[id] : (STATION[id] ? STATION[id].tot : null)
export const qtyFrac = (d, id) => STATION[id] && d.qty && +d.qty[id] > 0 ? +d.qty[id] / STATION[id].tot : 1
export const runKm = (d, id) => (d.runs && d.runs[id] && +d.runs[id].km) || d.runKm || 1
export const athKm = (d, id, w) => (d.runs && d.runs[id] && d.runs[id][w] != null && d.runs[id][w] !== '') ? +d.runs[id][w] : runKm(d, id)
export const isPartial = (d, id, w) => athKm(d, id, w) < runKm(d, id) * 0.8
export function runTotals(d) {
  let t = 0, km = 0, n = 0
  SEGS.forEach((g, i) => { if (g.type !== 'run') return; const v = split(d, i); if (v != null) { t += v; km += runKm(d, g.id); n++ } })
  return { t, km, n, pace: km ? t / km : null }
}
export function totals(d, plan, type) {
  let t = 0, o = 0, n = 0
  SEGS.forEach((g, i) => { if (type && g.type !== type) return; const v = split(d, i); if (v != null) { t += v; o += plan.obj[g.id] || 0; n++ } })
  return { t, o, n, d: n ? t - o : null }
}

export function stStats(d, i) {
  const g = SEGS[i], rel = d.relays[g.id] || [], total = split(d, i)
  const work = { A: 0, B: 0 }, n = { A: 0, B: 0 }
  let open = false
  rel.forEach(r => { const x = relDur(r); if (x == null) open = true; else { work[r.w] = (work[r.w] || 0) + x; n[r.w] = (n[r.w] || 0) + 1 } })
  const trans = (total != null && !open && rel.length) ? total - work.A - work.B : null
  let tIn = null, tSw = 0, tOut = null
  const a = segStart(d, i), e = d.cp[i]
  if (rel.length && a != null && rel[0].s != null) tIn = (rel[0].s - a) / 1000
  for (let k = 1; k < rel.length; k++) if (rel[k].s != null && rel[k - 1].e != null) tSw += (rel[k].s - rel[k - 1].e) / 1000
  const last = rel[rel.length - 1]
  if (last && last.e != null && e != null) tOut = (e - last.e) / 1000
  return { total, work, n, trans, tIn, tSw, tOut, rel }
}

// Unité de comptage du « réalisé » d'un atelier (propre à la séance si changée)
export const unitOf = (d, plan, id) => (d.units && d.units[id]) || (plan.strat[id] || {}).u || STATION[id].u
export function totOf(d, plan, id, u) {
  const st = plan.strat[id] || {}
  if (u === st.u) return st.tot
  if (u === 's') return workObjective(plan, id)
  const nat = STATION[id]; return nat && nat.u === u ? nat.tot : null
}
export function relAmt(d, plan, id, k, r) {
  if (r && r.a != null && r.b != null) return { a: r.a, b: r.b, own: true }
  if (unitOf(d, plan, id) !== (plan.strat[id] || {}).u) return null
  const p = planRelays(plan, id)[k]
  return (p && (!r || p.w === r.w)) ? { a: p.a, b: p.b, own: false } : null
}
export function relObj(d, plan, id, k, r) {
  if (r && r.a != null && r.b != null) { const tot = totOf(d, plan, id, unitOf(d, plan, id)); return tot ? workObjective(plan, id) * (r.b - r.a) / tot : null }
  const p = planRelays(plan, id)[k]
  return p && r && p.w === r.w ? workObjective(plan, id) * p.frac : null
}

// ---------- pointage (renvoie une nouvelle copie de data) ----------
const clone = d => JSON.parse(JSON.stringify(d))
function planned(plan, id, k, w) { const p = planRelays(plan, id)[k]; return p && p.w === w ? { a: p.a, b: p.b } : { a: null, b: null } }

export const actions = {
  start(d, now) { d = clone(d); d.startedAt = now; return d },
  endSegment(d, t) { d = clone(d); const i = nextIdx(d); if (i >= 0) d.cp[i] = t; return d },
  roxStart(d, t, w, plan) {
    d = clone(d); const i = nextIdx(d); if (i < 0 || SEGS[i].type !== 'rox') return d
    d.cp[i] = t; const id = SEGS[i + 1].id
    d.relays[id].push({ w, s: t, e: null, ...planned(plan, id, d.relays[id].length, w) }); return d
  },
  startRelay(d, t, w, plan) {
    d = clone(d); const id = SEGS[nextIdx(d)].id
    d.relays[id].push({ w, s: t, e: null, ...planned(plan, id, d.relays[id].length, w) }); return d
  },
  swapRelay(d, t, w, plan) {
    d = clone(d); const id = SEGS[nextIdx(d)].id, rs = d.relays[id], l = rs[rs.length - 1]
    if (l && l.e == null) l.e = t
    rs.push({ w, s: t, e: null, ...planned(plan, id, rs.length, w) }); return d
  },
  // Tour de piste bouclé pendant une course (le dernier tour se termine par « Fin course »)
  lap(d, t) { d = clone(d); const i = nextIdx(d); if (i < 0 || SEGS[i].type !== 'run') return d; const id = SEGS[i].id; d.laps = { ...(d.laps || {}) }; d.laps[id] = [...(d.laps[id] || []), t]; return d },
  stopRelay(d, t) { d = clone(d); const id = SEGS[nextIdx(d)].id, rs = d.relays[id], l = rs[rs.length - 1]; if (l && l.e == null) l.e = t; return d },
  exitStation(d, t) { d = clone(d); const i = nextIdx(d), id = SEGS[i].id, rs = d.relays[id], l = rs[rs.length - 1]; if (l && l.e == null) l.e = t; d.cp[i] = t; return d },
  reset(d) { const e = emptyData(d.runKm); return { ...e, runs: d.runs, units: d.units, note: d.note } },
}

/** Séance à deux athlètes (le second peut ne pas avoir encore rejoint le duo : son prénom suffit) */
export const hasB = s => !!(s && s.athletes && (s.athletes.B || (s.names && s.names.B)))
/** Hyrox Relay à 4 : chaque athlète (A, B, C, D) fait 2 courses et 2 ateliers ; chrono commun, sans relais dans les ateliers */
export const isRelay4 = s => !!(s && ((s.data && s.data.relay4) || (s.athletes && s.athletes.C)))
export const RELAY_SLOTS = ['A', 'B', 'C', 'D']
/** Lettre de l'athlète qui fait le segment k (0 à 7 : course k+1 et atelier k+1) dans un relais */
export const relayOwner = k => RELAY_SLOTS[Math.min(3, Math.max(0, k >> 1))]
/** Athlètes dont on affiche le cardio */
export const hrSlots = s => isRelay4(s) ? RELAY_SLOTS.filter(w => s.athletes && s.athletes[w]) : hasB(s) ? ['A', 'B'] : ['A']
/** Duo (relais dans les ateliers) : pas pour un relais à 4 */
export const isDuoSession = s => hasB(s) && !isRelay4(s)

/**
 * Hyrox saisi après coup : temps (s) des 8 courses et 8 ateliers, Roxzone totale (ou déduite du temps total),
 * répartie sur les 15 transitions. Renvoie les données de séance (points de passage cumulés en ms) ou {error}.
 */
export function pastData({ times, rox, total, runKm = 1, date, start = '10:00', rpe = null, avgHR = null, note = '' }) {
  const main = SEGS.filter(g => g.type !== 'rox').reduce((a, g) => a + (times[g.id] || 0), 0)
  let R = rox > 0 ? rox : total > 0 ? total - main : 0
  if (R < 0) return { error: 'Le temps total est plus court que la somme des courses et des ateliers.' }
  const nR = SEGS.filter(g => g.type === 'rox').length, d = emptyData(runKm)
  let c = 0
  d.cp = SEGS.map(g => { c += g.type === 'rox' ? R / nR : times[g.id]; return Math.round(c * 1000) })
  const [h, m] = String(start || '10:00').split(':').map(Number)
  d.startedAt = new Date(date + 'T' + String(h || 0).padStart(2, '0') + ':' + String(m || 0).padStart(2, '0') + ':00').getTime()
  d.manual = true; d.note = note || ''
  if (rpe) d.rpe = rpe
  if (avgHR) d.avgHR = avgHR
  return d
}

/** Nouvelle durée (s) du relais k : on déplace sa frontière avec le suivant (ou le précédent pour le dernier) ; null si impossible */
export function setRelayDur(rs, k, v) {
  const x = rs.map(z => ({ ...z })), r = x[k], ms = Math.round(v * 1000)
  if (r.s == null || r.e == null || ms <= 0) return null
  // Relais collés : la frontière bouge ensemble ; s'il y avait un temps mort entre les deux, on ne touche au voisin que s'il est chevauché
  if (k < x.length - 1) { const n = x[k + 1], e = r.s + ms; if (n.e != null && e >= n.e - 500) return null; const glued = n.s != null && Math.abs(n.s - r.e) < 300; r.e = e; if (n.s != null && (glued || e > n.s)) n.s = e }
  else if (k > 0) { const p = x[k - 1], s0 = r.e - ms; if (p.s != null && s0 <= p.s + 500) return null; const glued = p.e != null && Math.abs(r.s - p.e) < 300; r.s = s0; if (p.e != null && (glued || s0 < p.e)) p.e = s0 }
  else return null
  return x
}

/**
 * Recalage sur les temps officiels (résultats HYROX) : courses et ateliers repris tels quels,
 * Roxzone officielle répartie entre les passages Rox au prorata de ceux pointés dans l'app.
 * Les relais d'un atelier sont recalés proportionnellement dans la nouvelle durée de l'atelier.
 * off : { runs: [8 s], st: [8 s], rox: s total, total?: temps final officiel (s) } ; renvoie de nouvelles données (l'original est gardé dans cpApp)
 */
export function recalOfficial(d, off) {
  const old = d.cp.map((c, i) => c == null ? null : (c - segStart(d, i)) / 1000)
  if (old.some(v => v == null)) throw new Error('Séance incomplète : tous les segments doivent être pointés')
  const roxIdx = SEGS.map((g, i) => g.type === 'rox' ? i : -1).filter(i => i >= 0)
  const roxApp = roxIdx.reduce((a, i) => a + old[i], 0)
  // Temps final officiel donné : la Roxzone absorbe la différence (les temps par segment sont arrondis à la seconde)
  if (+off.total > 0) off = { ...off, rox: +off.total - off.runs.reduce((a, b) => a + +b, 0) - off.st.reduce((a, b) => a + +b, 0) }
  const dur = SEGS.map((g, i) => g.type === 'run' ? +off.runs[g.k] : g.type === 'st' ? +off.st[g.k] : (roxApp > 0 ? old[i] / roxApp * off.rox : off.rox / roxIdx.length))
  if (dur.some(v => !(v > 0))) throw new Error('Temps officiels incomplets')
  const nd = JSON.parse(JSON.stringify(d))
  if (!nd.cpApp) nd.cpApp = d.cp.slice()
  let t = 0; nd.cp = dur.map(v => Math.round((t += v) * 1000))
  SEGS.forEach((g, i) => {
    if (g.type !== 'st') return
    const a0 = segStart(d, i), a1 = d.cp[i], b0 = i ? nd.cp[i - 1] : 0, b1 = nd.cp[i], k = a1 > a0 ? (b1 - b0) / (a1 - a0) : 1
    ;(nd.relays[g.id] || []).forEach(r => ['s', 'e'].forEach(f => { if (r[f] != null) r[f] = Math.round(b0 + (Math.min(a1, Math.max(a0, r[f])) - a0) * k) }))
  })
  nd.official = { runs: off.runs.map(Number), st: off.st.map(Number), rox: +off.rox, at: new Date().toISOString() }
  return nd
}
/** Retour aux temps pointés dans l'app */
export function undoOfficial(d) { if (!d.cpApp) return d; const nd = JSON.parse(JSON.stringify(d)); nd.cp = d.cpApp.slice(); delete nd.cpApp; delete nd.official; return nd }
