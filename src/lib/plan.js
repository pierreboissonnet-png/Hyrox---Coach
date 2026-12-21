// Plan d'entraînement jusqu'à la course : semaines figées (phases, progression, semaines allégées),
// séances ciblées sur les lacunes (les miennes et celles du coéquipier), suivi des séances validées,
// recalcul en cas de retard ou d'avance. Repères généraux de préparation, pas un avis médical.
import { STATION, STATIONS, fmt } from './hyrox.js'
import { phaseFor, DRILLS } from './program.js'
import { stationGaps } from './gaps.js'

const pad = n => String(n).padStart(2, '0')
export const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
export const mondayOf = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d) }
export const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const SLOTS = { 3: [0, 2, 5], 4: [0, 1, 3, 5], 5: [0, 1, 3, 4, 5], 6: [0, 1, 2, 3, 4, 5] }
const TEMPLATES = {
  fondation: ['z2', 'force', 'ateliers', 'z2', 'seuil', 'z2'],
  developpement: ['seuil', 'force', 'ateliers', 'z2', 'compromis', 'z2'],
  specifique: ['compromis', 'force', 'seuil', 'z2', 'simu', 'ateliers'],
  affutage: ['seuil', 'ateliers', 'z2', 'simu', 'z2', 'repos'],
  course: ['z2', 'rappel', 'repos', 'z2', 'repos', 'repos'],
  entretien: ['z2', 'force', 'ateliers', 'seuil', 'z2', 'z2'],
}
// Autres formats (version 2, lib/formats.js) : course à pied, trail, obstacles (Spartan), Hurricane Heat
const C = (o) => ({ ...o, entretien: o.fondation })
const TEMPLATES_BY = {
  run: C({ fondation: ['z2', 'force', 'vma', 'z2', 'seuil', 'longue'], developpement: ['seuil', 'force', 'vma', 'z2', 'allure', 'longue'], specifique: ['allure', 'force', 'vma', 'z2', 'seuil', 'longue'], affutage: ['seuil', 'z2', 'vma', 'z2', 'allure', 'repos'], course: ['z2', 'rappelr', 'repos', 'z2', 'repos', 'repos'] }),
  trail: C({ fondation: ['z2', 'force', 'cote', 'z2', 'seuil', 'longue'], developpement: ['cote', 'force', 'seuil', 'z2', 'longue', 'z2'], specifique: ['cote', 'force', 'longue', 'z2', 'seuil', 'z2'], affutage: ['cote', 'z2', 'seuil', 'z2', 'z2', 'repos'], course: ['z2', 'rappelr', 'repos', 'z2', 'repos', 'repos'] }),
  ocr: C({ fondation: ['z2', 'force', 'portes', 'z2', 'cote', 'longue'], developpement: ['seuil', 'force', 'obstacles', 'z2', 'portes', 'longue'], specifique: ['obstacles', 'force', 'cote', 'z2', 'longue', 'portes'], affutage: ['seuil', 'obstacles', 'z2', 'portes', 'z2', 'repos'], course: ['z2', 'rappelr', 'repos', 'z2', 'repos', 'repos'] }),
  hh: C({ fondation: ['z2', 'force', 'portes', 'z2', 'ruck', 'z2'], developpement: ['ruck', 'force', 'portes', 'z2', 'obstacles', 'z2'], specifique: ['ruck', 'force', 'portes', 'z2', 'obstacles', 'ruck'], affutage: ['ruck', 'portes', 'z2', 'obstacles', 'z2', 'repos'], course: ['z2', 'rappelr', 'repos', 'z2', 'repos', 'repos'] }),
}
export const INTENSE = ['seuil', 'compromis', 'simu', 'rappel', 'allure', 'vma', 'cote', 'obstacles', 'rappelr']
const ZONE = { z2: 'Z2', seuil: 'Z4', allure: 'Z4', force: 'Z3', ateliers: 'Z3–Z4', compromis: 'Z4', simu: 'Z4', rappel: 'Z4', repos: '—', vma: 'Z5', longue: 'Z2', cote: 'Z4', portes: 'Z3', obstacles: 'Z4', ruck: 'Z2', rappelr: 'Z4' }
const BASE_MIN = { z2: 45, seuil: 50, allure: 50, force: 60, ateliers: 55, compromis: 55, simu: 75, rappel: 35, repos: 20, vma: 45, longue: 80, cote: 55, portes: 50, obstacles: 55, ruck: 90, rappelr: 30 }

// --------------------------------------------------------------- blocs prêts à lancer
const r5 = v => Math.round(v / 5) * 5, r25 = v => Math.round(v / 2.5) * 2.5
const sc = (n, f) => Math.max(2, Math.round(n * f))
const DRILL = {
  ski: f => ({ ex: 'ski', sets: sc(6, f), rest: 60, target: { meters: 250 }, note: 'allure course, poussée des hanches' }),
  push: f => ({ ex: 'push', sets: sc(6, f), rest: 90, target: { meters: 12.5 }, note: 'lourd, gainage, petits pas rapides' }),
  pull: f => ({ ex: 'pull', sets: sc(5, f), rest: 90, target: { meters: 12.5 }, note: 'pieds calés, bras-jambes' }),
  burp: f => ({ ex: 'burp', sets: sc(5, f), rest: 60, target: { meters: 10 }, note: 'rythme régulier, atterrissage pieds à plat' }),
  row: f => ({ ex: 'row', sets: sc(4, f), rest: 90, target: { meters: 500 }, note: 'cadence 26–30' }),
  farm: f => ({ ex: 'farm', sets: sc(4, f), rest: 90, target: { meters: 100 }, note: 'lourd, épaules basses' }),
  lunge: f => ({ ex: 'lunge', sets: sc(4, f), rest: 90, target: { meters: 20 }, note: 'genou arrière qui frôle le sol' }),
  wb: f => ({ ex: 'wb', sets: sc(5, f), rest: 60, target: { reps: 20 }, note: 'sans pause, respiration en haut' }),
}
const blk = (o) => ({ name: '', w: 'A', note: '', ...o })
const quarter = st => STATION[st].u === ' reps' ? { reps: 25 } : { meters: Math.round(STATION[st].tot / 4) }

/** Applique le ressenti : charge progressive vers la charge visée, consignes de technique */
function withNeed(b, st, ctx) {
  const S = ctx.self && ctx.self[st]; if (!S || !S.state) return b
  if (S.state === 'charge' && S.cur && S.target) { const load = Math.min(Math.max(S.cur, S.target), r25(S.cur + (S.target - S.cur) * Math.min(1, (ctx.prog || 0) / 0.75))); return { ...b, target: { ...b.target, load }, note: [b.note, `charge ${String(load).replace('.', ',')} kg (de ${S.cur} vers ${S.target})`].filter(Boolean).join(' · ') } }
  if (S.state === 'technique') return { ...b, sets: b.sets + 1, note: 'technique d’abord : charge modérée, mouvement propre, filmez-vous' }
  if (S.state === 'inconnu') return { ...b, note: 'découverte : apprenez le geste à charge légère' }
  if (S.state === 'vitesse') return { ...b, note: [b.note, 'à allure course ou plus vite'].filter(Boolean).join(' · ') }
  if (S.state === 'physique') return { ...b, sets: b.sets + 1, rest: Math.max(30, b.rest - 15), note: [b.note, 'récupération courte pour habituer le cardio'].filter(Boolean).join(' · ') }
  return b
}
/** Séance de force : charges calculées sur les 1RM estimés quand ils existent */
export function forceBlocks(rm = {}, phase, f = 1, avoid = []) {
  const pct = phase === 'affutage' || phase === 'course' ? 0.7 : phase === 'specifique' ? 0.75 : 0.8
  const reps = pct >= 0.8 ? 5 : 6, sets = phase === 'affutage' || phase === 'course' ? 3 : sc(4, f)
  const load = k => rm[k] ? r25(rm[k] * pct) : null
  const L = [
    blk({ ex: 'squat', sets, rest: 150, target: { reps, ...(load('squat') ? { load: load('squat') } : {}), rir: 2 } }),
    blk({ ex: 'deadlift', sets: Math.max(2, sets - 1), rest: 150, target: { reps, ...(load('deadlift') ? { load: load('deadlift') } : {}), rir: 2 } }),
    blk({ ex: 'bentrow', sets: 3, rest: 90, target: { reps: 8, ...(load('bentrow') ? { load: r25(rm.bentrow * 0.72) } : {}) } }),
    blk({ ex: 'lunges', sets: 3, rest: 90, target: { reps: 10 }, note: 'par jambe' }),
    { type: 'group', fmt: 'superset', rounds: 3, rest: 60, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A', items: [{ ex: 'plank', name: '', target: { time: 45 }, note: '' }, { ex: 'pallof', name: '', target: { reps: 10 }, note: 'par côté' }] },
  ]
  return L.filter(b => !avoid.includes(b.ex))
}
/**
 * Blocs d'une journée (null pour la simulation, qui se fait au format Hyrox, et pour le repos)
 * ctx : {focus:[st], e1rm, phase, factor, pace (s/km), min}
 */
export function blocksFor(key, ctx = {}) {
  const f = ctx.factor || 1, pace = ctx.pace || 330, focus = (ctx.focus && ctx.focus.length ? ctx.focus : ['wb', 'lunge']).filter(st => STATION[st])
  switch (key) {
    case 'z2': return [blk({ ex: 'run', sets: 1, rest: 0, target: { time: (ctx.min || 45) * 60 }, note: 'zone 2 : vous pouvez parler en phrases complètes (vélo ou rameur possibles)' })]
    case 'seuil': return ctx.phase === 'fondation' || ctx.phase === 'entretien'
      ? [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 600 }, note: 'échauffement' }), blk({ ex: 'run', sets: 3, rest: 120, target: { time: 480 }, note: 'au seuil (Z4), allure tenue 3 fois' })]
      : [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 600 }, note: 'échauffement' }), blk({ ex: 'run', sets: sc(5, f), rest: 90, target: { meters: 1000, time: Math.round(pace) }, note: 'allure course Hyrox' })]
    case 'allure': return [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 600 }, note: 'échauffement' }), blk({ ex: 'run', sets: 3, rest: 120, target: { meters: 2000, time: Math.round(pace * 2) }, note: 'allure course : objectif de régularité' })]
    case 'force': return forceBlocks(ctx.e1rm, ctx.phase, f)
    case 'ateliers': return focus.slice(0, 3).map(st => withNeed(blk(DRILL[st](f)), st, ctx))
    case 'compromis': {
      const a = focus[0], b = focus[1] || (a === 'wb' ? 'ski' : 'wb')
      return [{ type: 'group', fmt: 'circuit', rounds: f < 0.9 ? 1 : 2, rest: 120, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A',
        items: [{ ex: 'run', name: '', target: { meters: 1000, time: Math.round(pace) }, note: 'allure course' }, withNeed({ ex: a, name: '', target: quarter(a), note: '', sets: 1, rest: 0 }, a, ctx), { ex: 'run', name: '', target: { meters: 1000, time: Math.round(pace) }, note: '' }, withNeed({ ex: b, name: '', target: quarter(b), note: '', sets: 1, rest: 0 }, b, ctx)] }]
    }
    case 'rappel': return [blk({ ex: 'run', sets: 3, rest: 90, target: { meters: 500, time: Math.round(pace / 2) }, note: 'allure course, rien de nouveau' }), ...focus.slice(0, 2).map(st => withNeed(blk({ ex: st, sets: 1, rest: 90, target: quarter(st) }), st, ctx))]
    case 'rappelr': return [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 900 }, note: 'footing facile' }), blk({ ex: 'run', sets: 3, rest: 90, target: { meters: 500, time: Math.round(pace / 2) }, note: 'allure course, rien de nouveau' })]
    case 'vma': return [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 900 }, note: 'échauffement + 3 accélérations' }), blk({ ex: 'run', sets: sc(8, f), rest: 60, target: { meters: 400, time: Math.round(pace * 0.4 * 0.88) }, note: 'vite mais régulier (VMA)' })]
    case 'longue': return [blk({ ex: ctx.sport === 'trail' || ctx.sport === 'ocr' ? 'hike' : 'run', sets: 1, rest: 0, target: { time: (ctx.min || 80) * 60 }, note: ctx.sport === 'run' ? 'sortie longue en zone 2, derniers 15 min à allure course' : 'sortie longue en nature, avec dénivelé : marche active dans les fortes pentes' })]
    case 'cote': return [blk({ ex: 'run', sets: 1, rest: 60, target: { time: 900 }, note: 'échauffement' }), blk({ ex: 'run', sets: sc(8, f), rest: 90, target: { time: 60 }, note: 'montée en côte, retour en marchant' }), blk({ ex: 'lunges', sets: 3, rest: 60, target: { reps: 12 }, note: 'descente : renfo excentrique, par jambe' })]
    case 'portes': return [blk({ ex: 'farm', sets: sc(5, f), rest: 90, target: { meters: 100 }, note: 'lourd : seau, sac, kettlebells' }), blk({ ex: 'sbclean', sets: 4, rest: 90, target: { reps: 10 }, note: 'sandbag' }), blk({ ex: 'hang', sets: 4, rest: 60, target: { time: 40 }, note: 'grip : suspension à la barre' }), blk({ ex: 'pullup', sets: 4, rest: 90, target: { reps: 6 }, note: 'pour la corde et les murs' })]
    case 'obstacles': return [{ type: 'group', fmt: 'circuit', rounds: f < 0.9 ? 3 : 4, rest: 120, restItem: 0, minutes: 12, work: 40, target: {}, w: 'A',
      items: [{ ex: 'run', name: '', target: { meters: 800 }, note: 'terrain varié si possible' }, { ex: 'pullup', name: '', target: { reps: 6 }, note: '' }, { ex: 'farm', name: '', target: { meters: 50 }, note: '' }, { ex: 'burpee', name: '', target: { reps: ctx.phase === 'specifique' ? 30 : 15 }, note: 'pénalité Spartan : 30' }, { ex: 'hang', name: '', target: { time: 30 }, note: '' }] }]
    case 'ruck': return [blk({ ex: 'ruck', sets: 1, rest: 0, target: { time: (ctx.min || 90) * 60 }, note: 'sac lesté (débuter à 8–10 kg), chaussures et matériel du jour J ; buvez et mangez en marchant' }), blk({ ex: 'burpee', sets: 3, rest: 60, target: { reps: 20 }, note: 'sac sur le dos si possible' })]
    default: return null
  }
}

function describe(key, ctx) {
  const pace = ctx.pace ? fmt(ctx.pace) + '/km' : 'allure course'
  const fl = (ctx.focus || []).filter(st => STATION[st]).map(st => STATION[st].label)
  const duo = ctx.duo ? ` Avec ${ctx.partner || 'votre partenaire'}, en relais comme le jour J.` : ''
  switch (key) {
    case 'z2': return ['Endurance fondamentale', 'Course, vélo ou rameur facile, on peut parler. Fin : 4 lignes droites.']
    case 'seuil': return ['Course au seuil', ctx.phase === 'fondation' || ctx.phase === 'entretien' ? '3 × 8 min au seuil, récup 2 min.' : `${sc(5, ctx.factor || 1)} × 1 km à ${pace}, récup 1 min 30.`]
    case 'allure': return ['Allure course', `3 × 2 km à ${pace}, récup 2 min : la course est votre point à travailler.`]
    case 'force': return ['Force spécifique', 'Squat, soulevé de terre, rowing, fentes, gainage' + (ctx.e1rm && (ctx.e1rm.squat || ctx.e1rm.deadlift) ? ' (charges calculées sur vos 1RM estimés).' : ' ; 4 × 5–6, 2 répétitions en réserve.')]
    case 'ateliers': return ['Ateliers ' + (fl.length ? fl.slice(0, 3).join(' + ') : 'techniques'), (fl.length ? (ctx.focus || []).slice(0, 3).map(st => DRILLS[st]).join(' · ') : 'Rotation sur les 8 ateliers, technique propre, 3 tours.') + duo]
    case 'compromis': return [ctx.duo ? 'Compromised running en duo' : 'Compromised running', `${ctx.factor < 0.9 ? 2 : 4} × (1 km à ${pace} + 1 atelier : ${fl.slice(0, 2).join(', ') || 'Wall Balls, SkiErg'}).` + duo]
    case 'simu': return [ctx.duo ? 'Simulation duo' : 'Simulation', (ctx.phase === 'affutage' ? 'Demi-simulation (4 courses + 4 ateliers) à allure course.' : 'Simulation complète ou 3/4, pointage dans l’app.') + duo]
    case 'rappel': return ['Rappel d’intensité', '3 × 500 m allure course + 2 ateliers courts. Rien de nouveau.']
    case 'rappelr': return ['Rappel d’intensité', '15 min facile puis 3 × 500 m allure course. Rien de nouveau.']
    case 'vma': return ['Fractionné court (VMA)', `${sc(8, ctx.factor || 1)} × 400 m vite, récup 1 min.`]
    case 'longue': return ['Sortie longue', ctx.sport === 'run' ? `${ctx.min || 80} min en zone 2, les 15 dernières à allure course.` : `${ctx.min || 80} min en nature avec dénivelé, marche active dans les fortes pentes.`]
    case 'cote': return ['Côtes', `${sc(8, ctx.factor || 1)} × 1 min en montée, retour en marchant, puis fentes pour les descentes.`]
    case 'portes': return ['Portés et grip', 'Farmer carry, sandbag, suspension à la barre, tractions : ce que demandent seaux, sacs, corde et barres.']
    case 'obstacles': return ['Circuit obstacles', `${(ctx.factor || 1) < 0.9 ? 3 : 4} tours : 800 m + tractions + portés + burpees (pénalité Spartan : 30) + suspension.`]
    case 'ruck': return ['Marche lestée (rucking)', `${ctx.min || 90} min avec le sac lesté et le matériel du jour J, puis 3 × 20 burpees. Durée en hausse chaque semaine.`]
    default: return ['Repos ou mobilité', 'Marche, étirements, rouleau. Sommeil 8 h.']
  }
}

/** Type de semaine selon le format de la course (Hyrox par défaut) */
export function planKind(race) {
  const sp = race && race.sport
  if (!sp || sp === 'hyrox' || sp === 'fitness' || sp === 'libre') return 'hyrox'
  if (sp === 'ocr') return /^hh/.test(race.variant || '') ? 'hh' : race.variant === 'strail' ? 'trail' : 'ocr'
  return sp === 'trail' ? 'trail' : 'run'
}
const hhHours = r => ({ hh4: 4, hh12: 12, hh24: 24 })[(r && r.variant) || ''] || 4
const raceKm = r => (r && r.km) || ({ '5k': 5, '10k': 10, semi: 21.1, marathon: 42.2 })[(r && r.variant) || ''] || 10

/**
 * Génère les semaines du plan à partir de la semaine de `from` jusqu'à la semaine de course (8 semaines sans course).
 * o : {race, from (ISO), perWeek, gaps, duo: {focus, partner, notes}, e1rm, pace, level (−1 retard / 0 / +1 avance), pains (zones)}
 */
export function generateWeeks(o) {
  const start = mondayOf(o.from), perWeek = Math.min(6, Math.max(3, o.perWeek || 4))
  const raceMon = o.race ? mondayOf(o.race.race_date) : null
  const W = raceMon ? Math.max(1, Math.round((new Date(raceMon) - new Date(start)) / (7 * 864e5)) + 1) : 8
  const myFocus = stationGaps(o.gaps || []), duo = o.duo && o.race && o.race.format === 'duo' ? o.duo : null
  let pool = [...new Set([...(duo ? duo.both || [] : []), ...myFocus, ...(duo ? duo.carry || [] : [])])]
  const others = STATIONS.map(x => x.id).filter(id => !pool.includes(id))
  const top = (o.gaps || []).slice(0, 4), runG = top.find(g => g.kind === 'run')
  const runGap = !!runG && runG.need !== 'endurance' && runG.need !== 'compromis', engineGap = top.some(g => g.kind === 'engine') || (runG && runG.need === 'endurance'), compNeed = runG && runG.need === 'compromis'
  const self = {}; (o.gaps || []).forEach(g => { if (g.st && g.self) self[g.st] = g.self; if (g.st && g.need && !self[g.st]) self[g.st] = { state: g.need } })
  const weeks = []
  let lastPhase = null, k = 0
  for (let w = 0; w < W; w++) {
    const ws = addDays(start, 7 * w)
    const left = o.race ? Math.ceil((new Date(o.race.race_date + 'T12:00:00') - new Date(ws + 'T12:00:00')) / (7 * 864e5)) : null
    const ph = phaseFor(o.race ? Math.max(0, left) : null)
    if (ph.id !== lastPhase) { k = 0; lastPhase = ph.id } else k++
    const build = ['fondation', 'developpement', 'specifique', 'entretien'].includes(ph.id)
    const deload = build && k % 4 === 3
    let factor = ph.id === 'affutage' ? 0.7 : ph.id === 'course' ? 0.5 : Math.min(1.15, 0.9 + 0.05 * (k % 4) + 0.02 * Math.floor(k / 4))
    if (deload) factor = 0.75
    factor = Math.max(0.5, Math.round((factor + 0.07 * (o.level || 0) * (build ? 1 : 0.4)) * 100) / 100)
    const kind = planKind(o.race)
    let keys = (kind === 'hyrox' ? TEMPLATES : TEMPLATES_BY[kind])[ph.id].slice(0, perWeek)
    if (kind === 'hyrox' && runGap && (ph.id === 'developpement' || ph.id === 'specifique')) { const z = keys.lastIndexOf('z2'); if (z >= 0) keys[z] = 'allure' }
    if (kind === 'hyrox' && compNeed && (ph.id === 'developpement' || ph.id === 'fondation') && !keys.includes('compromis')) { const z = keys.lastIndexOf('z2'); if (z >= 0) keys[z] = 'compromis' }
    if (deload) keys = keys.map(x => x === 'simu' ? 'ateliers' : x)
    // lacunes en priorité chaque semaine ; les autres ateliers tournent pour garder la technique
    const focus = (pool.length >= 3 ? [0, 1, 2].map(j => pool[(w * 2 + j) % pool.length]) : [...pool, ...[0, 1, 2].map(j => others[(w * 2 + j) % others.length])]).filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3)
    const duoKey = duo ? ['simu', 'compromis', 'ateliers'].find(x => keys.includes(x)) : null
    const placed = placeKeys(keys, perWeek, o.template)
    const mk = (pk, i, label, slot) => {
      const key = pk.key, date = addDays(ws, i)
      if (key === 'coach') { const t = pk.coach, cl = (COACH_ACTS.find(a => a[0] === t.act) || [0, 'Cours'])[1]
        return { date, day: label, key, title: (t.label || cl) + ' (avec coach)', detail: `${(COACH_INFO[t.act] || COACH_INFO.autre).what.replace(/^./, c => c.toUpperCase())}, ${+t.min || 60} min. Rien d’autre à prévoir pour ce créneau.` + (pk.replaces ? ` Il compte pour « ${describe(pk.replaces, { phase: ph.id, factor })[0]} » dans le plan.` : ''), zone: COACH_ZONE[t.intensity] || 'Z3', min: +t.min || 60, focus: [], duo: false, blocks: null, coach: { act: t.act, intensity: t.intensity || 'modere' }, fixed: true, slot, replaces: pk.replaces || null } }
      const isDuo = !!duoKey && key === duoKey
      const ctx = { sport: kind, focus: isDuo ? [...new Set([...(duo.focus || []), ...focus])] : focus, e1rm: o.e1rm, phase: ph.id, factor, pace: o.pace, duo: isDuo, partner: duo && duo.partner, self, prog: W > 1 ? w / (W - 1) : 1 }
      let min = r5(BASE_MIN[key] * (key === 'repos' ? 1 : factor) + (engineGap && key === 'z2' ? 10 : 0))
      // Hurricane Heat : la marche lestée s'allonge au fil des semaines (jusqu'à environ la moitié de l'épreuve)
      if (key === 'ruck') min = r5(Math.min(hhHours(o.race) * 30, 60 + 150 * (W > 1 ? w / (W - 1) : 1)) * (ph.id === 'affutage' ? 0.6 : 1))
      if (key === 'longue' && kind === 'run') min = r5(Math.min(raceKm(o.race) >= 30 ? 150 : raceKm(o.race) >= 20 ? 105 : 70, 50 + 70 * (W > 1 ? w / (W - 1) : 1)) * factor)
      if (pk.renfo && pk.slotMin) min = r5(pk.slotMin)   // créneau sans coach : la durée choisie dans la semaine type est respectée
      ctx.min = min
      const [title, detail0] = describe(key, ctx), blocks = blocksFor(key, ctx)
      // consignes issues du ressenti (charge visée, technique) visibles dans le programme
      const extra = (blocks || []).flatMap(b => b.type === 'group' ? b.items : [b]).filter(b => b.ex && STATION[b.ex] && b.note && /charge \d|technique d|découverte/.test(b.note)).map(b => STATION[b.ex].label + ' : ' + b.note.split(' · ').filter(x => /charge \d|technique|découverte/.test(x)).join(', '))
      const detail = detail0 + (extra.length ? ' ' + extra.join(' ; ') + '.' : '')
      return { date, day: label, key, title: pk.renfo ? title + ' (renfo sans coach)' : title, detail: pk.renfo ? 'Votre créneau de renfo libre, rempli selon vos lacunes. ' + detail : detail, zone: ZONE[key], min, focus: ctx.focus.slice(0, 3), duo: isDuo, blocks, slot, ...(pk.fixed ? { fixed: true } : {}) }
    }
    // une journée peut compter deux séances (ex. spinning le matin + renfo le soir)
    const days = DAYS.flatMap((label, i) => [mk(placed[i], i, label, 1), ...(placed[i].second ? [mk(placed[i].second, i, label, 2)] : [])])
    weeks.push({ start: ws, phase: { id: ph.id, label: ph.label, note: ph.note }, factor, deload, focus, days })
  }
  return weeks
}

/**
 * Cours avec coach non suivi ce jour-là : l'app propose la séance du plan qu'il remplaçait (ou de l'endurance facile).
 * Annulable avec restoreCoach. ctx : {pace, e1rm, self}
 */
export function skipCoach(plan, date, slot, ctx = {}) {
  return { ...plan, weeks: plan.weeks.map(w => ({ ...w, days: w.days.map(d => {
    if (d.date !== date || d.key !== 'coach' || (d.slot || 1) !== (slot || 1)) return d
    const key = d.replaces || 'z2', c = { focus: w.focus, phase: w.phase.id, factor: w.factor, pace: ctx.pace, e1rm: ctx.e1rm, self: ctx.self, prog: 0.5 }
    const min = r5(BASE_MIN[key] * w.factor); c.min = min
    const [title, detail] = describe(key, c)
    return { ...d, key, title, detail: 'Pas de cours ce jour-là : séance du plan à la place. ' + detail, zone: ZONE[key], min, blocks: blocksFor(key, c), fixed: false, coachSkipped: { title: d.title, detail: d.detail, zone: d.zone, min: d.min, coach: d.coach, replaces: d.replaces } }
  }) })), log: [...(plan.log || []), { date, text: 'Cours avec coach non suivi le ' + date.split('-').reverse().slice(0, 2).join('/') + ' : séance du plan à la place.' }].slice(-20) }
}
export function restoreCoach(plan, date, slot) {
  return { ...plan, weeks: plan.weeks.map(w => ({ ...w, days: w.days.map(d => d.date !== date || !d.coachSkipped || (d.slot || 1) !== (slot || 1) ? d
    : { ...d, ...d.coachSkipped, key: 'coach', blocks: null, fixed: true, coachSkipped: undefined }) })) }
}

/** Lacunes principales (sans la mention « données insuffisantes ») : sert à détecter un changement */
export const gapLabels = gaps => (gaps || []).filter(g => g.kind !== 'test').slice(0, 4).map(g => g.label)

// --------------------------------------------------------------- semaine type
// template[i] (lundi = 0) : {type: 'free' | 'coach' | 'renfo' | 'rest', act, label, min, intensity: 'facile' | 'modere' | 'intense'}
// Ce que l'app comprend de chaque cours (effet d'entraînement et activité enregistrée quand il est fait)
export const COACH_INFO = {
  spinning: { what: 'vélo d’intérieur en groupe, en musique : intervalles et côtes, surtout du cardio (zones 3 à 4)', ex: 'bike' },
  crosstraining: { what: 'circuits fonctionnels (charges, sauts, rameur…) proches des ateliers Hyrox', ex: 'strength' },
  renfo: { what: 'renforcement musculaire guidé (poids du corps, haltères, barre)', ex: 'strength' },
  course: { what: 'séance de course encadrée (fractionné ou endurance)', ex: 'run' },
  natation: { what: 'natation : cardio sans impact, bonne récupération active', ex: 'swim' },
  hyrox: { what: 'travail des ateliers Hyrox et enchaînements course-atelier', ex: 'strength' },
  yoga: { what: 'mobilité et souplesse : récupération', ex: 'yoga' },
  autre: { what: 'cours encadré', ex: 'other' },
}
export const COACH_RPE = { facile: 4, modere: 6, intense: 8 }
// Contenu possible d'un cours (facultatif, à préciser après coup) et ce qu'il travaille
export const COACH_KINDS = {
  spinning: [['endurance', 'Endurance'], ['intervalles', 'Intervalles / HIIT'], ['cotes', 'Côtes / force'], ['mixte', 'Mixte']],
  crosstraining: [['force', 'Force'], ['metcon', 'Cardio / Metcon'], ['gym', 'Gymnastique'], ['mixte', 'Mixte']],
  renfo: [['haut', 'Haut du corps'], ['bas', 'Bas du corps'], ['complet', 'Corps entier'], ['gainage', 'Gainage / abdos'], ['hiit', 'HIIT / cardio-renfo']],
  course: [['fractionne', 'Fractionné'], ['seuil', 'Seuil / tempo'], ['endurance', 'Endurance'], ['cotes', 'Côtes']],
  natation: [['technique', 'Technique'], ['endurance', 'Endurance'], ['intervalles', 'Intervalles']],
  hyrox: [['ateliers', 'Ateliers'], ['compromis', 'Course + ateliers'], ['simu', 'Simulation'], ['force', 'Force spécifique']],
  yoga: [['mobilite', 'Mobilité'], ['souplesse', 'Souplesse'], ['relax', 'Récupération']],
  autre: [['cardio', 'Cardio'], ['renfo', 'Renforcement'], ['mixte', 'Mixte']],
}
export const COACH_ACTS = [['spinning', 'Spinning / RPM'], ['crosstraining', 'Cross-training / circuit'], ['renfo', 'Renforcement / body pump'], ['course', 'Course en club'], ['natation', 'Natation'], ['hyrox', 'Cours Hyrox'], ['yoga', 'Yoga / pilates'], ['autre', 'Autre cours']]
const COACH_KEY = { spinning: ['z2', 'seuil'], crosstraining: ['compromis', 'ateliers', 'force'], renfo: ['force'], course: ['seuil', 'z2', 'allure'], natation: ['z2'], hyrox: ['compromis', 'ateliers', 'simu'], yoga: [], autre: [] }
const COACH_ZONE = { facile: 'Z2', modere: 'Z3', intense: 'Z4' }
/** Répartit les séances du plan autour de la semaine type. Renvoie [{i, key, coach?}] pour les 7 jours */
export function placeKeys(keys, perWeek, template) {
  if (!template || !template.some(t => t && ((t.type && t.type !== 'free') || t.second))) { const sl = SLOTS[perWeek]; return [0, 1, 2, 3, 4, 5, 6].map(i => ({ i, key: sl.indexOf(i) >= 0 ? keys[sl.indexOf(i)] : 'repos' })) }
  const left = [...keys], out = Array(7).fill(null), out2 = Array(7).fill(null)
  const coachOf = (t, i) => { const want = t.intensity === 'intense' ? [...(COACH_KEY[t.act] || [])].reverse() : COACH_KEY[t.act] || []
    const k = want.find(x => left.includes(x)); if (k) left.splice(left.indexOf(k), 1); return { i, key: 'coach', coach: t, replaces: k || null } }
  const renfoOf = (i, t) => { const k = ['force', 'ateliers', 'compromis'].find(x => left.includes(x)); if (k) left.splice(left.indexOf(k), 1); return { i, key: k || 'force', renfo: true, slotMin: +(t && t.min) || null } }
  // 1. cours avec coach : ils remplacent la séance du plan la plus proche
  template.forEach((t, i) => {
    if (t && t.type === 'coach') out[i] = coachOf(t, i)
    if (t && t.second && t.second.type === 'coach') out2[i] = coachOf(t.second, i)
  })
  template.forEach((t, i) => { if (t && t.type === 'rest') out[i] = { i, key: 'repos', fixed: true } })
  // 2. renfo sans coach : la séance de force (sinon ateliers) du plan s'y place, avec un contenu ciblé
  template.forEach((t, i) => { if (t && t.type === 'renfo' && !out[i]) out[i] = renfoOf(i, t); if (t && t.second && t.second.type === 'renfo' && !out2[i]) out2[i] = renfoOf(i, t.second) })
  // 3. le reste sur les jours libres, en espaçant (préférence aux créneaux habituels)
  const free = [0, 1, 2, 3, 4, 5, 6].filter(i => !out[i]), pref = [...SLOTS[6], 6]
  const order = [...free].sort((a, b) => pref.indexOf(a) - pref.indexOf(b))
  const hard = i => !!out[i] && (INTENSE.includes(out[i].key) || (out[i].coach && out[i].coach.intensity === 'intense'))
  left.forEach(k => {
    const i = order.find(d => !out[d] && !(INTENSE.includes(k) && (hard(d - 1) || hard(d + 1)))) ?? order.find(d => !out[d])
    if (i != null) out[i] = { i, key: k }
  })
  return out.map((x, i) => ({ ...(x || { i, key: 'repos' }), ...(out2[i] ? { second: out2[i] } : {}) }))
}

/**
 * Séances de course à ajouter à la semaine en cours, d'après ce qui a été fait.
 * o : {week, doneOn, today, gaps, pace} → [{key, title, detail, min, zone, blocks}]
 */
export function runSuggestions(o) {
  const { week, doneOn, today } = o
  const freeDays = week.days.filter(d => d.key === 'repos' && (d.slot || 1) === 1 && d.date >= today && !d.fixed && !week.days.some(x => x.date === d.date && x.key !== 'repos'))
  if (!freeDays.length) return { days: [], list: [] }
  const work = week.days.filter(d => d.key !== 'repos' && d.date < today), done = work.filter(d => doneOn(d.date)).length
  const ratio = work.length ? done / work.length : 1
  const gaps = o.gaps || [], runGap = gaps.some(g => g.kind === 'run'), engine = gaps.some(g => g.kind === 'engine'), forceGap = gaps.some(g => g.kind === 'force')
  const st = gaps.filter(g => g.kind === 'station').map(g => g.st).slice(0, 3)
  const has = k => week.days.filter(d => k.includes(d.key) || (d.coach && k.includes((COACH_INFO[d.coach.act] || {}).ex === 'run' ? 'z2' : (COACH_INFO[d.coach.act] || {}).ex === 'strength' ? 'force' : (COACH_INFO[d.coach.act] || {}).ex === 'bike' ? 'z2' : ''))).length
  const pace = o.pace || 330, L = []
  const f = week.factor || 1, ctx = { focus: st.length ? st : week.focus, e1rm: o.e1rm, phase: week.phase && week.phase.id, factor: f, pace, self: o.self, prog: 0.5 }
  const run = (key, title, min, zone, detail, blocks, why) => ({ key, kind: 'course', title, min, zone, detail, blocks, why })
  if (ratio < 0.6) L.push(run('z2', 'Footing de reprise', 30, 'Z2', 'Séances manquées cette semaine : 30 min faciles plutôt que de tout rattraper.', [{ ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: 1800 }, note: 'très facile' }], 'reprise'))
  else {
    if (runGap) L.push(run('seuil', 'Fractionné court', 40, 'Z4', `8 × 400 m à ${Math.floor(pace * 0.92 / 60)}:${String(Math.round(pace * 0.92 % 60)).padStart(2, '0')}/km, récup 1 min : la course est votre point à travailler.`, [{ ex: 'run', name: '', sets: 1, rest: 60, w: 'A', target: { time: 600 }, note: 'échauffement' }, { ex: 'run', name: '', sets: 8, rest: 60, w: 'A', target: { meters: 400, time: Math.round(pace * 0.92 * 0.4) }, note: '' }], 'course à travailler'))
    if (st.length && has(['ateliers', 'compromis', 'simu']) < 2) { const [t, dd] = describe('ateliers', ctx); L.push({ key: 'ateliers', kind: 'hyrox', title: t, min: r5(55 * f), zone: 'Z3–Z4', detail: dd, blocks: blocksFor('ateliers', ctx), why: 'vos ateliers à travailler' }) }
    if (forceGap || has(['force']) === 0) { const [t, dd] = describe('force', ctx); L.push({ key: 'force', kind: 'renfo', title: 'Renfo : ' + t.toLowerCase(), min: r5(55 * f), zone: 'Z3', detail: dd, blocks: blocksFor('force', ctx), why: forceGap ? 'force à développer' : 'pas de renfo cette semaine' }) }
    if (engine || has(['z2', 'seuil', 'allure']) < 2) L.push(run('z2', 'Footing zone 2', 40, 'Z2', '40 min faciles : la base aérobie qui fait tenir les 8 km de course.', [{ ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: 2400 }, note: 'zone 2' }], 'endurance'))
    if (ratio >= 0.9) L.push(run('z2', 'Sortie longue facile', 60, 'Z2', 'Semaine bien suivie : 50 à 60 min faciles en bonus.', [{ ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: 3300 }, note: 'zone 2, terrain plat' }], 'semaine bien suivie'))
    if (!L.length) L.push(run('z2', 'Footing récupération', 30, 'Z1–Z2', '30 min très faciles, utile le lendemain d’une séance dure.', [{ ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: 1800 }, note: 'très facile' }], 'récupération'))
  }
  return { days: freeDays, list: L.slice(0, 3), ratio }
}
/** Ajoute une séance proposée à un jour libre de la semaine */
/** Échange le contenu de deux jours du plan (séance déplacée à un autre jour ; l'autre jour prend sa place) */
export const CONTENT_KEYS = ['key', 'title', 'detail', 'zone', 'min', 'blocks', 'focus', 'duo', 'fixed', 'coach', 'replaces', 'coachSkipped', 'added', 'renfo']
export function moveDay(plan, from, fromSlot, to, toSlot = 1) {
  let A = null, B = null
  plan.weeks.forEach(w => w.days.forEach(d => { if (d.date === from && (d.slot || 1) === (fromSlot || 1)) A = d; if (d.date === to && (d.slot || 1) === (toSlot || 1)) B = d }))
  if (!A || !B || A === B) return plan
  const pick = d => Object.fromEntries(CONTENT_KEYS.map(k => [k, d[k]]))
  const ca = pick(A), cb = pick(B)
  const fr = x => x.split('-').reverse().slice(0, 2).join('/')
  return { ...plan, weeks: plan.weeks.map(w => ({ ...w, days: w.days.map(d => d === A ? { ...d, ...cb, moved: true } : d === B ? { ...d, ...ca, moved: true } : d) })),
    log: [...(plan.log || []), { date: to, text: `Déplacée : ${A.title} du ${fr(from)} au ${fr(to)}` + (B.key !== 'repos' ? ` (${B.title} passe au ${fr(from)})` : '') }].slice(-20) }
}
export function addToWeek(plan, weekStart, date, s) {
  return { ...plan, weeks: plan.weeks.map(w => w.start !== weekStart ? w : { ...w, days: w.days.map(d => d.date !== date || (d.slot || 1) !== 1 ? d : { ...d, key: s.key, title: s.title, detail: s.detail, zone: s.zone, min: s.min, blocks: s.blocks, added: true }) }),
    log: [...(plan.log || []), { date, text: `Ajout : ${s.title} le ${date.split('-').reverse().slice(0, 2).join('/')}` }].slice(-20) }
}

/** Nouveau plan complet */
export function createPlan(o) {
  return { v: 1, created: o.from, raceId: o.race ? o.race.id : null, raceDate: o.race ? o.race.race_date : null, raceName: o.race ? o.race.name : null, format: o.race ? o.race.format : 'solo',
    perWeek: o.perWeek, level: 0, gapsAt: gapLabels(o.gaps), template: o.template || null, weeks: generateWeeks(o), log: [{ date: o.from, text: 'Plan créé' + (o.race ? ' jusqu’à ' + o.race.name : '') + '.' }] }
}
/** Recalcule à partir de la semaine en cours en gardant l'historique des semaines passées */
export function replan(prev, o, why) {
  const mon = mondayOf(o.from), level = o.level != null ? o.level : prev.level || 0
  const past = (prev.weeks || []).filter(w => w.start < mon)
  // la semaine en cours garde ses jours passés tels quels
  const fresh = generateWeeks({ ...o, level })
  const cur = (prev.weeks || []).find(w => w.start === mon)
  if (cur && fresh[0]) fresh[0] = { ...fresh[0], days: fresh[0].days.map((d, i) => d.date < o.from ? cur.days[i] || d : d) }
  return { ...prev, raceId: o.race ? o.race.id : null, raceDate: o.race ? o.race.race_date : null, raceName: o.race ? o.race.name : null, format: o.race ? o.race.format : 'solo',
    perWeek: o.perWeek, level, gapsAt: gapLabels(o.gaps), template: o.template || null, weeks: [...past, ...fresh], log: [...(prev.log || []), { date: o.from, text: why }].slice(-20) }
}

/**
 * Suivi : doneOn(dateISO) → true si une séance a été faite ce jour-là (ou cochée).
 * Renvoie l'assiduité, les séances manquées récentes et l'état (retard / avance / dans les temps).
 */
export function progress(plan, doneOn, today, o = {}) {
  const days = (plan.weeks || []).flatMap(w => w.days.map(d => ({ ...d, week: w.start })))
  const work = days.filter(d => d.key !== 'repos')
  // on ne compte que les jours depuis la création du plan (pas de « retard » sur des jours antérieurs)
  const past = work.filter(d => d.date < today && d.date >= (plan.created || '0')), recent = past.filter(d => d.date >= addDays(today, -14))
  const done = past.filter(d => doneOn(d.date)), rDone = recent.filter(d => doneOn(d.date))
  const missedKey = recent.filter(d => !doneOn(d.date) && INTENSE.includes(d.key))
  const total = work.length, doneAll = work.filter(d => d.date <= today && doneOn(d.date)).length
  const adh = past.length ? done.length / past.length : null, adh14 = recent.length ? rDone.length / recent.length : null
  let status = 'ok', why = ''
  // Bienveillant : pas d'alerte les 2 premières semaines du plan ; les activités faites en plus compensent les séances manquées ;
  // alerte seulement si moins de la moitié du plan a été suivie sur 2 semaines (au moins 4 séances prévues).
  const young = plan.created && plan.created > addDays(today, -14)
  const eff = recent.length ? Math.min(1, (rDone.length + Math.min(o.extras || 0, recent.length - rDone.length)) / recent.length) : null
  if (!young && recent.length >= 4 && eff < 0.5) { status = 'behind'; why = `${rDone.length} séance(s) du plan sur ${recent.length} ces 2 dernières semaines${o.extras ? ' (+ ' + o.extras + ' activité(s) en plus)' : ''}` }
  else if (recent.length >= 3 && adh14 >= 0.9 && ((o.ach != null && o.ach >= 1.02) || (o.extras || 0) >= 2)) { status = 'ahead'; why = `${Math.round(adh14 * 100)} % des séances faites${o.ach != null && o.ach >= 1.02 ? ', objectifs dépassés (' + Math.round(o.ach * 100) + ' %)' : ''}${(o.extras || 0) >= 2 ? `, ${o.extras} séances en plus` : ''}` }
  if (o.raceChanged) { status = 'race'; why = 'la course visée a changé (date ou objectif principal)' }
  return { total, doneAll, past: past.length, done: done.length, adh, adh14, missedKey, status, why }
}
/** Pourcentage réalisé d'une semaine (séances passées ou du jour) */
export function weekDone(week, doneOn, today) {
  const w = week.days.filter(d => d.key !== 'repos'); const p = w.filter(d => d.date <= today)
  return { n: w.length, done: w.filter(d => doneOn(d.date)).length, due: p.length }
}
