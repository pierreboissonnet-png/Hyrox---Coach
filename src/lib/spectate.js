// Mode spectateur : calculs affichés aux spectateurs (fonctions pures, testées dans tests/spectate.test.js).
// Arrivée estimée, temps par segment, cardio par zone, récupération entre relais, partage du travail,
// et règle d'affichage des encouragements sur la montre (même règle que WatchModel.swift).
import { SEGS, STATION } from './hyrox.js'
import { nextIdx, segStart, split, runKm } from './session.js'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const kindOf = g => g.type === 'st' ? 'st' : 'move'   // ateliers / déplacements (course + Roxzone)

/**
 * Arrivée estimée d'un Hyrox en cours.
 * Temps réel au dernier pointage + segments restants du plan, corrigés du rythme constaté
 * (séparément course/Roxzone et ateliers ; les 3 derniers segments comptent double).
 * Renvoie { total (s), at (ms, heure d'arrivée), spread (± s), planTotal, proj[i] = fin estimée du segment i (s), done }
 */
export function eta(d, plan, now) {
  if (!d || d.startedAt == null) return null
  const obj = id => +plan.obj[id] || 0
  const planTotal = SEGS.reduce((a, g) => a + obj(g.id), 0)
  const i = nextIdx(d)
  const proj = SEGS.map((g, j) => d.cp[j] != null ? d.cp[j] / 1000 : null)
  if (i < 0) { const total = d.cp[d.cp.length - 1] / 1000; return { total, at: d.startedAt + total * 1000, spread: 0, planTotal, proj, done: true } }
  const acc = { st: [0, 0], move: [0, 0] }
  for (let j = 0; j < i; j++) {
    const g = SEGS[j], a = split(d, j), o = obj(g.id)
    if (a == null || !o) continue
    const w = j >= i - 3 ? 2 : 1
    acc[kindOf(g)][0] += a * w; acc[kindOf(g)][1] += o * w
  }
  const all = [acc.st[0] + acc.move[0], acc.st[1] + acc.move[1]]
  const f = k => acc[k][1] > 0 ? clamp(acc[k][0] / acc[k][1], 0.75, 1.4) : all[1] > 0 ? clamp(all[0] / all[1], 0.75, 1.4) : 1
  const t0 = segStart(d, i) / 1000, e = Math.max(0, (now - d.startedAt) / 1000 - t0)
  let t = t0 + Math.max(e, obj(SEGS[i].id) * f(kindOf(SEGS[i])))
  proj[i] = t
  let planRem = obj(SEGS[i].id)
  for (let j = i + 1; j < SEGS.length; j++) { t += obj(SEGS[j].id) * f(kindOf(SEGS[j])); proj[j] = t; planRem += obj(SEGS[j].id) }
  return { total: t, at: d.startedAt + t * 1000, spread: Math.round(Math.max(10, planRem * 0.04)), planTotal, proj, done: false }
}

/** Lignes « Temps » : courses et ateliers (la Roxzone est regroupée à part), réalisé, plan, écart, cumul */
export function splitRows(d, plan, est) {
  const i = nextIdx(d), rows = []
  let rox = 0, roxPlan = 0
  SEGS.forEach((g, j) => {
    const a = split(d, j), o = +plan.obj[g.id] || 0
    if (g.type === 'rox') { if (a != null) { rox += a; roxPlan += o } return }
    const cur = j === i
    const a2 = a
    rows.push({ id: g.id, i: j, type: g.type, label: g.type === 'run' ? g.label : (STATION[g.id] || g).label, t: a2, plan: o || null,
      diff: a2 != null && o ? a2 - o : null, cum: d.cp[j] != null ? d.cp[j] / 1000 : null, est: est && est.proj ? est.proj[j] : null,
      kmh: g.type === 'run' && a2 ? Math.round(runKm(d, g.id) / (a2 / 3600) * 10) / 10 : null, cur, done: a != null })
  })
  return { rows, rox, roxDiff: roxPlan ? rox - roxPlan : null }
}

/** Partage du travail en atelier (secondes de relais par athlète) et nombre de relais faits */
export function workShare(d) {
  const t = { A: 0, B: 0 }; let n = 0
  Object.values(d.relays || {}).forEach(rs => rs.forEach(r => { if (r.s != null && r.e != null && (r.w === 'A' || r.w === 'B')) { t[r.w] += (r.e - r.s) / 1000; n++ } }))
  const tot = t.A + t.B
  return { A: t.A, B: t.B, pA: tot ? Math.round(t.A / tot * 100) : null, pB: tot ? 100 - Math.round(t.A / tot * 100) : null, relays: n }
}

/** Allure moyenne en course (s/km) sur les courses terminées */
export function runPace(d) {
  let t = 0, km = 0
  SEGS.forEach((g, j) => { if (g.type !== 'run') return; const a = split(d, j); if (a != null) { t += a; km += runKm(d, g.id) } })
  return km ? t / km : null
}

/** Zone (1 à 5) d'une FC, zones = FC de début des zones 2 à 5 (z[1]..z[4]) */
export const zoneOf = (z, v) => { let k = 1; for (let i = 1; i < 5; i++) if (z && v >= z[i]) k = i + 1; return k }

/** Temps passé dans chaque zone (s) d'une série { t: [s], bpm: [] } ; les trous de plus de 10 s ne comptent pas */
export function zoneTimes(series, zones) {
  const out = [0, 0, 0, 0, 0]
  if (!series || !series.t || series.t.length < 2) return out
  for (let k = 0; k < series.t.length - 1; k++) {
    const dt = series.t[k + 1] - series.t[k]
    if (dt > 0 && dt <= 10) out[zoneOf(zones, series.bpm[k]) - 1] += dt
  }
  return out
}

const bpmAt = (series, t) => {
  let best = null, bd = 1e9
  for (let k = 0; k < series.t.length; k++) { const dd = Math.abs(series.t[k] - t); if (dd < bd) { bd = dd; best = series.bpm[k] } }
  return bd <= 5 ? best : null
}
/** Récupération pendant les relais : baisse moyenne de la FC (bpm) pendant les 30 premières secondes où le partenaire travaille */
export function recovery(series, d, slot) {
  if (!series || !series.t || !series.t.length) return null
  const drops = []
  Object.values(d.relays || {}).forEach(rs => rs.forEach(r => {
    if (r.w === slot || r.s == null || r.e == null || (r.e - r.s) < 25000) return
    const a = bpmAt(series, r.s / 1000), b = bpmAt(series, r.s / 1000 + 30)
    if (a != null && b != null) drops.push(b - a)
  }))
  return drops.length ? Math.round(drops.reduce((x, y) => x + y, 0) / drops.length) : null
}

/** Avancement : segments faits, ateliers faits (sur 8) */
export function progress(d) {
  const i = nextIdx(d), done = i < 0 ? SEGS.length : i
  return { done, total: SEGS.length, stations: SEGS.slice(0, done).filter(g => g.type === 'st').length }
}

/**
 * Encouragement affichable sur la montre maintenant ? (même règle que la montre)
 * Oui : en course, en récupération, ou pendant la pause du relais (le partenaire travaille), sauf dans les 8 s avant le changement.
 * Non : au travail, en Roxzone, avant une étape, au départ, à l'arrivée, et dans les 10 s qui suivent un appui.
 */
export function encAllowed(view, slot, now, lastTap) {
  if (!view || view.done || view.k === 'start' || !view.t0) return false
  if (lastTap && now - lastTap < 10000) return false
  if (view.rel) {
    if (view.rel.w === slot) return false
    if (view.rel.T) { const left = view.rel.s / 1000 + view.rel.T - now / 1000; if (left <= 8) return false }
    return true
  }
  if (view.rest && view.rest > now) return true
  return view.ph === 'run' || view.ph === 'rest'
}

/** Regroupe les encouragements en un bandeau : « Marine t'encourage » + « + Julie et 1 autre » */
export function encBanner(list) {
  if (!list || !list.length) return null
  const names = [...new Set(list.map(x => x.name))]
  const more = names.length - 1
  return { title: names[0] + " t'encourage", body: list[0].body || '', more: more <= 0 ? null : '+ ' + names[1] + (more > 1 ? ' et ' + (more - 1) + (more - 1 > 1 ? ' autres' : ' autre') : ''), ids: list.map(x => x.id) }
}

export const ENC_MAX = 60, CHAT_MAX = 500
export const EMOJIS = ['💪', '🔥', '👏', '🚀', '❤️', '😂', '🏁', '⚡️', '🙌', '😮‍💨']
export const PRESETS = ['Lâche rien !', 'Vous êtes au top', 'Dernier effort', 'Fiers de vous', 'Allez allez allez !', 'Respire et relance']
