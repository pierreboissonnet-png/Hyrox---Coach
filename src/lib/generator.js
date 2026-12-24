// Générateur de séance : combien on est, la durée, l'objectif, le matériel et l'envie du jour ;
// l'app tire un FORMAT dans un catalogue (rotation, EMOM, AMRAP, chipper, pyramide, binômes, défi d'équipe,
// jeu de cartes, tabata, intervalles, force), en évitant les derniers utilisés, et calcule les cibles de chacun.
// Le coach (Apple Intelligence, voir coachgen.js) peut imposer le format, le nom, l'explication et des exclusions.
import { STATION, fmt } from './hyrox.js'
import { forceBlocks } from './plan.js'

export const EQUIP = [['ski', 'SkiErg'], ['row', 'Rameur'], ['wb', 'Wall ball'], ['kb', 'Kettlebells'], ['sled', 'Sled'], ['sandbag', 'Sacs lestés'], ['bike', 'Vélo / air bike']]
export const GOALS = [['simu', 'Simulation Hyrox'], ['faibles', 'Points faibles'], ['cardio', 'Cardio'], ['force', 'Force et portés']]
export const LEVELS = [['deb', 'Débutant'], ['moy', 'Intermédiaire'], ['conf', 'Confirmé']]
export const MOODS = [['fun', 'Fun'], ['court', 'Court et intense'], ['jambes', 'Jambes fatiguées'], ['binomes', 'En binômes'], ['defi', 'Défi']]

const PACE = { deb: 345, moy: 300, conf: 270 }   // s/km
// Durée approximative d'un passage à chaque poste (s), pour annoncer combien de fois le refaire pendant la course
// Rendement à chaque poste (unités par seconde, niveau intermédiaire) : sert à fixer l'objectif de chacun
// pendant que le coureur fait sa boucle (mètres, répétitions ou calories)
const RATE = { ski: 4.2, row: 4.5, wb: 0.32, push: 0.55, farm: 1.6, burp: 0.22, burpee: 0.25, airbike: 0.27, mountain: 1, goblet: 0.28, airsquat: 0.5, lunges: 0.4, jumplunge: 0.45 }
const LVL = { deb: 0.8, moy: 1, conf: 1.15 }
const NAME = { ski: 'SkiErg', row: 'Rameur', wb: 'Wall balls', push: 'Sled push', farm: 'Farmers carry', burp: 'Burpees broad jump', burpee: 'Burpees', airbike: 'Air bike', mountain: 'Mountain climbers', goblet: 'Goblet squat', airsquat: 'Squats', lunges: 'Fentes lestées', jumplunge: 'Fentes sautées', plank: 'Gainage' }
/** Objectif d'une personne à un poste pendant `sec` secondes : « 720 m », « 45 », « 14 cal » ; null pour un gainage */
function postGoal(post, p, sec) {
  const [ex, target] = post, r = RATE[ex]; if (!r) return null
  const ergo = ['ski', 'row', 'push', 'airbike'].includes(ex) && p.sex === 'F' ? 0.88 : 1
  const v = r * (LVL[p.level || 'moy'] || 1) * ergo * sec
  if (target.meters != null) return Math.max(10, Math.round(v / (v >= 200 ? 50 : 10)) * (v >= 200 ? 50 : 10)) + ' m'
  if (target.cal != null) return Math.max(5, Math.round(v)) + ' cal'
  return String(Math.max(5, Math.round(v / 5) * 5))
}
const POST_SEC = { ski: 60, row: 55, wb: 50, push: 45, farm: 60, burp: 45, burpee: 40, airbike: 45, mountain: 30, goblet: 45, airsquat: 40, lunges: 50, jumplunge: 45, plank: 60 }
const WB = { F: { deb: [4, 15], moy: [4, 20], conf: [6, 25] }, M: { deb: [6, 15], moy: [6, 20], conf: [9, 25] } }

/** Postes possibles selon le matériel ; chaque poste = [ex, cible, libellé, remplacement éventuel] */
function stations(eq) {
  const has = k => eq.includes(k)
  return {
    ski: has('ski') ? ['ski', { meters: 250 }, 'SkiErg 250 m'] : ['burpee', { reps: 10 }, 'Burpees 10', 'burpees à la place du SkiErg'],
    row: has('row') ? ['row', { meters: 250 }, 'Rameur 250 m'] : has('bike') ? ['airbike', { cal: 12 }, 'Air bike 12 cal', 'vélo à la place du rameur'] : ['mountain', { reps: 30 }, 'Mountain climbers 30', 'à la place du rameur'],
    wb: has('wb') ? ['wb', { reps: 20 }, 'Wall balls 20'] : has('kb') ? ['goblet', { reps: 15 }, 'Goblet squat 15', 'à la place des wall balls'] : ['airsquat', { reps: 25 }, 'Squats 25', 'à la place des wall balls'],
    push: has('sled') ? ['push', { meters: 25 }, 'Sled push 25 m'] : (has('sandbag') || has('kb')) ? ['lunges', { meters: 20 }, 'Fentes lestées 20 m', 'fentes à la place du sled'] : ['jumplunge', { reps: 20 }, 'Fentes sautées 20', 'à la place du sled'],
    farm: (has('kb') || has('sandbag')) ? ['farm', { meters: 100 }, 'Farmers carry 100 m'] : ['plank', { time: 60 }, 'Gainage 1 min', 'à la place des portés'],
    burp: ['burp', { meters: 10 }, 'Burpees broad jump 10 m'],
  }
}


// ---------------------------------------------------------------- Mouvements des formats libres
// u : unité, pm : quantité par minute d'effort (niveau intermédiaire), legs : sollicite fortement les jambes, jump : impact
function moves(eq) {
  const has = k => eq.includes(k), L = []
  const m = (ex, u, pm, o = {}) => L.push({ ex, u, pm, legs: false, jump: false, ...o })
  if (has('ski')) m('ski', 'cal', 15)
  if (has('row')) m('row', 'cal', 16)
  if (has('bike')) m('airbike', 'cal', 14, { legs: true })
  if (has('wb')) m('wb', 'reps', 18, { legs: true, load: true })
  if (has('kb')) { m('kbswing', 'reps', 20, { load: true }); m('goblet', 'reps', 15, { legs: true, load: true }) }
  if (has('kb') || has('sandbag')) { m('farm', 'm', 120, { load: true }); m('lunges', 'reps', 16, { legs: true, load: true }) }
  if (has('sandbag')) m('sbclean', 'reps', 10, { legs: true, load: true })
  if (has('sled')) { m('push', 'm', 25, { legs: true }); m('pull', 'm', 30) }
  m('burpee', 'reps', 12, { legs: true, jump: true }); m('pushup', 'reps', 15); m('mountain', 'reps', 40)
  m('airsquat', 'reps', 25, { legs: true }); m('jumplunge', 'reps', 20, { legs: true, jump: true })
  m('plank', 's', 45); m('russian', 'reps', 30); m('hollow', 's', 30); m('run', 'm', 200, { legs: true, run: true })
  return L
}
const MNAME = { ...NAME, kbswing: 'Kettlebell swings', pull: 'Sled pull', sbclean: 'Sandbag cleans', pushup: 'Pompes', russian: 'Russian twists', hollow: 'Hollow hold', run: 'Course', row: 'Rameur', airbike: 'Air bike' }
const qty = (mv, minutes, team) => { const v = mv.pm * minutes
  if (mv.u === 'cal') return { cal: Math.max(5, Math.round(v)) }
  if (mv.u === 'm') return { meters: Math.max(mv.run ? 200 : 25, Math.round(v / (v >= 200 ? 100 : 25)) * (v >= 200 ? 100 : 25)) }
  if (mv.u === 's') return { time: Math.min(90, Math.max(20, Math.round(v / 15) * 15 || 30)) }
  return { reps: team ? Math.max(10, Math.round(v / 10) * 10) : Math.min(80, Math.max(5, Math.round(v / 5) * 5)) } }
const qtxt = t => t.cal != null ? t.cal + ' cal' : t.meters != null ? t.meters + ' m' : t.time != null ? fmt(t.time) : t.reps != null ? String(t.reps) : ''
const it = (mv, target, note = '') => ({ ex: mv.ex, name: '', target, note })
const line = (mv, target) => qtxt(target) + ' ' + (MNAME[mv.ex] || mv.ex)

// Générateur pseudo-aléatoire reproductible (même graine → même séance)
function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

// ---------------------------------------------------------------- Catalogue des formats
// goals : objectifs compatibles ; moods : envies qui le favorisent ; minN : nombre de personnes minimum
export const FORMATS_GEN = {
  rotation: { label: 'Rotation de postes', goals: ['simu', 'faibles'], moods: ['binomes'], minN: 1, legs: true },
  emom: { label: 'EMOM', goals: ['simu', 'faibles', 'cardio'], moods: ['court'], minN: 1 },
  amrap: { label: 'AMRAP', goals: ['simu', 'faibles', 'force'], moods: ['court', 'defi'], minN: 1 },
  chipper: { label: 'Chipper (tout d’une traite)', goals: ['simu', 'force'], moods: ['defi'], minN: 1 },
  pyramide: { label: 'Pyramide', goals: ['simu', 'cardio'], moods: ['fun'], minN: 1, legs: true },
  binomes: { label: 'Binômes « je travaille, tu tiens »', goals: ['simu', 'force', 'faibles'], moods: ['binomes', 'fun'], minN: 2 },
  equipe: { label: 'Défi d’équipe', goals: ['simu', 'cardio'], moods: ['defi', 'fun'], minN: 2 },
  cartes: { label: 'Jeu de cartes', goals: ['simu', 'force', 'cardio'], moods: ['fun'], minN: 1 },
  tabata: { label: 'Tabata', goals: ['cardio', 'faibles'], moods: ['court'], minN: 1 },
  intervalles: { label: 'Intervalles de course', goals: ['cardio'], moods: [], minN: 1, legs: true },
  force: { label: 'Force et portés', goals: ['force'], moods: [], minN: 1, legs: true },
}

/** Choix du format : compatible avec l'objectif et le groupe, favorisé par l'envie du jour, pas parmi les derniers */
export function pickFormat(o, r) {
  const n = (o.people || []).length || 1, mood = o.mood || [], avoid = o.avoid || []
  let C = Object.entries(FORMATS_GEN).filter(([, f]) => f.goals.includes(o.goal || 'simu') && n >= f.minN && !(mood.includes('jambes') && f.legs))
  if (!C.length) C = Object.entries(FORMATS_GEN).filter(([, f]) => n >= f.minN && !f.legs)
  const fresh = C.filter(([k]) => !avoid.includes(k)); if (fresh.length) C = fresh
  const W = C.map(([k, f]) => [k, 1 + 3 * f.moods.filter(m => mood.includes(m)).length])
  let x = r() * W.reduce((a, [, w]) => a + w, 0)
  for (const [k, w] of W) { x -= w; if (x <= 0) return k }
  return W[W.length - 1][0]
}

/** Exclusions tirées du texte libre (« pas de burpees », « mal au genou ») */
export function excludesFromText(t) {
  t = (t || '').toLowerCase(); const X = []
  if (/burpee/.test(t)) X.push('burpee', 'burp')
  if (/genou|cheville|saut|impact/.test(t)) X.push('jumplunge', 'burpee', 'burp', 'lunges', 'run')
  if (/épaule|epaule/.test(t)) X.push('ski', 'pushup', 'wb')
  if (/dos|lombaire/.test(t)) X.push('kbswing', 'sbclean', 'row', 'farm')
  if (/course|courir|pluie/.test(t)) X.push('run')
  if (/fente/.test(t)) X.push('lunges', 'jumplunge')
  return [...new Set(X)]
}

/**
 * o : { people: [{ name, level, sex, weak: [st] }], minutes, goal, equip: [ids], seed, mood: [ids], avoid: [formats récents],
 *       exclude: [ex], text, force: format imposé, name, why }
 * Renvoie { id, title, format, intro, why, blocks, steps, targets: [{ name, pace, wb, posts?, lines }], notes }
 */
export function generateSession(o) {
  const people = (o.people && o.people.length ? o.people : [{ name: 'Moi', level: 'moy' }]).slice(0, 30)
  const n = people.length, mood = o.mood || [], seed = o.seed || 0
  const min = Math.max(20, Math.min(120, o.minutes || 45))
  const r = rng(seed * 7919 + min * 31 + n * 101 + (o.goal || 'simu').length * 17 + mood.join('').length * 13 + 1)
  const ex0 = new Set([...(o.exclude || []), ...excludesFromText(o.text)])
  const legsOff = mood.includes('jambes')
  const M = moves(o.equip || []).filter(m => !ex0.has(m.ex) && !(legsOff && m.legs))
  const S = stations(o.equip || []), notes = []
  const sub = k => { if (S[k][3]) notes.push(S[k][2] + ' : ' + S[k][3]) }
  const warm = min <= 30 ? 6 : 8, cool = 5, main = min - warm - cool
  const targets = people.map(p => { const lv = p.level || 'moy', w = WB[p.sex === 'F' ? 'F' : 'M'][lv]
    return { name: p.name, pace: PACE[lv], wb: { load: w[0], reps: w[1] + ((p.weak || []).includes('wb') ? 5 : 0) }, weak: p.weak || [], level: lv, sex: p.sex } })
  const item = (k, extra) => { const [ex, target] = S[k]; return { ex, name: '', target: { ...target, ...(extra || {}) }, note: '' } }
  const blocks = [{ ex: legsOff ? 'row' : 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: warm * 60 }, note: legsOff ? 'échauffement léger + mobilité' : 'échauffement : footing + mobilité' }]
  if (legsOff && !M.some(m => m.ex === 'row')) blocks[0] = { ex: 'mobility', name: '', sets: 1, rest: 0, w: 'A', target: { time: warm * 60 }, note: 'échauffement : mobilité + gainage' }
  // Simulation et points faibles : les ateliers Hyrox passent en priorité, le reste varie
  const HY = ['ski', 'row', 'wb', 'push', 'pull', 'farm', 'lunges', 'burpee', 'run']
  const hyBonus = ['simu', 'faibles'].includes(o.goal || 'simu') ? 0.35 : 0
  const pick = (k, filt = () => true) => M.filter(filt).map(m => [m, r() - (HY.includes(m.ex) ? hyBonus : 0)]).sort((a, b) => a[1] - b[1]).map(x => x[0]).slice(0, k)
  const id = o.force && FORMATS_GEN[o.force] && n >= FORMATS_GEN[o.force].minN ? o.force : pickFormat({ ...o, people }, r)
  let title, format, steps = [], why = '', game = null
  const cardio = m => ['cal'].includes(m.u) || m.run
  const intense = mood.includes('court')

  if (id === 'force') {
    title = 'Force et portés'; format = n > 1 ? 'En ateliers, chacun à sa charge' : 'Force'
    blocks.push(...forceBlocks({}, 'developpement', 1, legsOff ? ['squat', 'lunges', 'deadlift'] : []).slice(0, 3).map(b => ({ name: '', w: 'A', note: '', ...b })))
    blocks.push({ type: 'group', fmt: 'circuit', rounds: 3, rest: 90, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A', items: [item('farm'), item('push'), item('wb')] })
    ;['farm', 'push', 'wb'].forEach(sub)
    steps = ['Mouvements de force : 3 à 4 séries chacun', '3 tours : ' + [S.farm[2], S.push[2], S.wb[2]].join(' + ')]
    why = 'Séance de force : charges lourdes, peu de répétitions, puis les portés Hyrox.'
  } else if (id === 'intervalles') {
    title = 'Cardio en intervalles'; format = n > 1 ? `Intervalles à ${n}, chacun à son allure` : 'Intervalles'
    const rounds = Math.max(4, Math.round(main * 0.6 / 4))
    blocks.push({ type: 'group', fmt: 'interval', rounds, rest: 60, restItem: 0, minutes: 10, work: 180, target: {}, w: 'A', items: [{ ex: 'run', name: '', target: { time: 180 }, note: 'allure 10 km' }] })
    const em = pick(2, m => m.u === 'cal' || m.ex === 'burpee'); const emm = Math.max(6, Math.round(main * 0.35 / 2) * 2)
    if (em.length) blocks.push({ type: 'group', fmt: 'emom', rounds: emm, rest: 0, restItem: 0, minutes: emm, work: 40, target: {}, w: 'A', items: em.map(m => it(m, qty(m, 0.6))) })
    steps = [`${rounds} × 3 min de course à allure 10 km, récupération 1 min`, ...(em.length ? [`EMOM ${emm} min : ` + em.map(m => line(m, qty(m, 0.6))).join(' / ')] : [])]
    why = 'Intervalles longs pour l’endurance de course, puis un EMOM court pour le cardio du haut du corps.'
  } else if (id === 'emom') {
    const L = pick(intense ? 2 : 3 + Math.floor(r() * 2)), mins = Math.max(L.length * 3, Math.round(main * 0.85 / L.length) * L.length)
    const w = intense ? 0.75 : 0.6
    title = `EMOM ${mins} min`; format = 'Chaque minute : le mouvement indiqué, puis repos jusqu’à la minute suivante'
    blocks.push({ type: 'group', fmt: 'emom', rounds: mins, rest: 0, restItem: 0, minutes: mins, work: 40, target: {}, w: 'A', items: L.map(m => it(m, qty(m, w))) })
    steps = L.map((m, i) => `Minute ${i + 1}${L.length > 1 ? ' (puis toutes les ' + L.length + ' min)' : ''} — ${line(m, qty(m, w))}`)
    why = `${L.length} mouvements en alternance : régulier, facile à suivre à plusieurs, chacun garde 15 à 20 s de récupération.`
  } else if (id === 'amrap') {
    const k = main >= 30 ? 2 : 1, dur = Math.max(8, Math.floor((main - (k - 1) * 3) / k))
    title = k > 1 ? `2 AMRAP de ${dur} min` : `AMRAP ${dur} min`; format = 'Un maximum de tours, chacun compte les siens'
    for (let j = 0; j < k; j++) { const L = pick(3, j === 0 ? cardio : m => !cardio(m)).concat(j === 0 ? [] : []); const L2 = L.length >= 2 ? L : pick(3)
      blocks.push({ type: 'group', fmt: 'amrap', rounds: 1, rest: 180, restItem: 0, minutes: dur, work: 40, target: {}, w: 'A', items: L2.map(m => it(m, qty(m, 0.4))) })
      steps.push(`AMRAP ${dur} min — ` + L2.map(m => line(m, qty(m, 0.4))).join(' + ') + (j < k - 1 ? ' · 3 min de récupération' : '')) }
    why = 'Format court et intense : on garde un rythme régulier, on compte ses tours pour se comparer la prochaine fois.'
  } else if (id === 'chipper') {
    const L = pick(Math.min(8, Math.max(5, Math.round(main / 6))), m => m.u !== 's')
    const f = main / L.length * 0.45
    title = 'Chipper « tout d’une traite »'; format = `Une seule fois chaque mouvement, dans l’ordre, le plus vite possible (limite ${main} min)`
    blocks.push({ type: 'group', fmt: 'circuit', rounds: 1, rest: 0, restItem: 0, minutes: main, work: 40, target: {}, w: 'A', items: L.map((m, i) => it(m, qty(m, f * (1.3 - i * 0.6 / L.length)))) })
    steps = L.map((m, i) => line(m, qty(m, f * (1.3 - i * 0.6 / L.length))))
    why = 'Un long effort continu, comme une course : on apprend à gérer son allure du début à la fin.'
  } else if (id === 'pyramide') {
    const [a, b] = pick(2, m => !m.run && m.u !== 's'), up = main >= 35 ? [200, 400, 600, 400, 200] : [200, 400, 200]
    const runM = M.find(m => m.run)
    title = 'Pyramide'; format = (runM ? 'Course ' : 'Cardio ') + 'qui monte puis redescend, avec deux mouvements entre chaque palier'
    const items = []; up.forEach((d, i) => { const f = d / 400
      items.push(runM ? { ex: 'run', name: '', target: { meters: d }, note: '' } : { ex: M.find(cardio) ? M.find(cardio).ex : 'mountain', name: '', target: { cal: Math.round(d / 40) }, note: '' })
      if (a) items.push(it(a, qty(a, f))); if (b && i % 2 === 1) items.push(it(b, qty(b, f))) })
    blocks.push({ type: 'group', fmt: 'circuit', rounds: 1, rest: 0, restItem: 0, minutes: main, work: 40, target: {}, w: 'A', items })
    steps = up.map((d, i) => `${runM ? 'Course ' + d + ' m' : 'Cardio palier ' + (i + 1)}${a ? ' + ' + line(a, qty(a, d / 400)) : ''}${b && i % 2 === 1 ? ' + ' + line(b, qty(b, d / 400)) : ''}`)
    why = 'La difficulté monte puis redescend : on finit sur une note rapide, idéal pour varier les allures.'
  } else if (id === 'binomes') {
    const L = pick(4), rounds = Math.max(2, Math.round(main / (L.length * 2.2)))
    title = 'Binômes « je travaille, tu tiens »'; format = 'Par deux : l’un fait le mouvement, l’autre tient la position ; on échange'
    blocks.push({ type: 'group', fmt: 'circuit', rounds, rest: 60, restItem: 0, minutes: main, work: 40, target: {}, w: 'A', items: L.map(m => it(m, qty(m, 0.8), 'partenaire : ' + (legsOff ? 'planche' : ['chaise contre le mur', 'planche', 'hollow hold'][Math.floor(r() * 3)]) + ' en attendant')) })
    steps = [`${rounds} tours, par deux`, ...L.map(m => line(m, qty(m, 0.8)) + ' — le partenaire tient la position, puis on échange')]
    why = n % 2 ? 'Nombre impair : un trio tourne à trois (deux tiennent, un travaille).' : 'Le travail en binôme motive et donne une récupération active.'
  } else if (id === 'equipe') {
    const L = pick(3, m => m.u !== 's'), mult = n * main / 3
    title = 'Défi d’équipe'; format = `Tout le groupe ensemble : finir le total le plus vite possible, partagé comme vous voulez`
    L.forEach(m => blocks.push({ ex: m.ex, name: '', sets: 1, rest: 0, w: 'A', target: qty(m, mult * 0.3, true), note: 'total de l’équipe : on se relaie quand on veut' }))
    steps = [...L.map(m => line(m, qty(m, mult * 0.3, true)) + ' au total'), 'Pendant qu’un travaille, les autres tiennent la planche ou récupèrent']
    why = 'Un objectif commun : chacun pousse pour l’équipe, les plus forts prennent plus de volume.'
  } else if (id === 'cartes') {
    const L = pick(4, m => m.u === 'reps').concat(pick(4)).filter((m, i, a) => a.findIndex(x => x.ex === m.ex) === i).slice(0, 4)
    const suits = ['♥', '♠', '♦', '♣']
    title = 'Jeu de cartes'; format = 'On tire une carte : sa couleur donne le mouvement, sa valeur le nombre (figures = 10, as = 11)'
    blocks.push({ ex: 'free', name: 'Jeu de cartes : ' + L.map((m, i) => suits[i] + ' ' + (MNAME[m.ex] || m.ex)).join(' · '), sets: 1, rest: 0, w: 'A', target: { time: main * 60 }, note: 'tirez les cartes à tour de rôle ; joker = 200 m de course ou 10 burpees pour tout le monde' })
    steps = [...L.map((m, i) => `${suits[i]} ${MNAME[m.ex] || m.ex}${m.u === 'm' ? ' (valeur × 10 m)' : m.u === 'cal' ? ' (valeur en calories)' : m.u === 's' ? ' (valeur × 5 s)' : ''}`), `Jusqu’à la fin du paquet ou ${main} min`]
    why = 'Le hasard des cartes rend la séance ludique : personne ne sait ce qui vient.'
    game = { moves: L.map(m => ({ name: MNAME[m.ex] || m.ex, u: m.u })), minutes: main }
  } else if (id === 'tabata') {
    const k = Math.max(2, Math.min(5, Math.floor(main / 5))), L = pick(k * 2 > M.length ? M.length : k * 2)
    title = `${k} tabatas`; format = '20 s d’effort, 10 s de repos, 8 fois ; 1 min entre les tabatas'
    for (let j = 0; j < k; j++) { const pair = [L[(2 * j) % L.length], L[(2 * j + 1) % L.length]].filter(Boolean)
      blocks.push({ type: 'group', fmt: 'tabata', rounds: 8, rest: 10, restItem: 0, minutes: 4, work: 20, target: {}, w: 'A', items: pair.map(m => it(m, {})) })
      steps.push(`Tabata ${j + 1} — ${pair.map(m => MNAME[m.ex] || m.ex).join(' / ')}`) }
    why = 'Très intense et très court : idéal quand le temps manque.'
  } else {
    // Rotation : autant de postes que de personnes (2 à 4), le coureur donne le signal
    const weak = [...new Set(people.flatMap(p => p.weak || []))].filter(st => STATION[st])
    const pool0 = o.goal === 'faibles' && weak.length ? weak.map(st => ({ ski: 'ski', row: 'row', wb: 'wb', push: 'push', pull: 'push', farm: 'farm', lunge: 'push', burp: 'burp' })[st]).filter(Boolean) : ['ski', 'wb', 'push', 'row', 'farm', 'burp']
    const pool = pool0.filter(k => !ex0.has(S[k][0]))
    const rot = [...new Set([...shuffle(pool.length ? pool : pool0, r)])]
    const posts = Math.max(1, Math.min(4, n)) - 1
    const chosen = (posts ? rot.slice(0, posts) : rot.slice(0, 2))
    chosen.forEach(sub)
    const runM = n >= 3 ? 600 : 800
    const runSec = Math.round(runM / 1000 * (people.reduce((a, p) => a + PACE[p.level || 'moy'], 0) / n) + 20)
    targets.forEach((t, i) => { t.posts = chosen.map(k => ({ k, name: NAME[S[k][0]] || S[k][2], goal: postGoal(S[k], people[i], runSec) })) })
    const goalsOf = k => targets.map(t => { const g = t.posts.find(x => x.k === k); return g && g.goal ? t.name + ' ' + g.goal : null }).filter(Boolean).join(' · ')
    const per = Math.round((runM / 1000) * 300 / 60 + 1.5)
    const rounds = Math.max(2, Math.round(main / (per * Math.max(1, n))) * Math.max(1, Math.min(4, n)))
    title = o.goal === 'faibles' ? 'Points faibles en rotation' : n > 1 ? `Rotation à ${n} postes` : 'Simulation courte'
    format = n > 1 ? `${Math.min(4, n)} postes en même temps : un court, les autres font un maximum à leur atelier ; au retour du coureur, on tourne` : 'Course + ateliers en enchaînement'
    blocks.push({ type: 'group', fmt: 'circuit', rounds: n > 1 ? Math.max(2, Math.round(rounds / Math.min(4, n))) : Math.max(3, Math.round(main / 9)), rest: n > 1 ? 0 : 90, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A',
      items: [{ ex: 'run', name: '', target: { meters: runM }, note: n > 1 ? 'au retour du coureur : tout le monde tourne' : 'allure course' }, ...chosen.map(k => n > 1 ? { ...item(k), target: S[k][1].time != null ? { time: runSec } : {}, note: 'en continu jusqu’au retour du coureur' + (goalsOf(k) ? ' · objectifs : ' + goalsOf(k) : '') } : item(k))] })
    steps = [`Course ${runM} m` + (n > 1 ? ' — à son retour, tout le monde change de poste' : ''),
      ...chosen.map(k => (n > 1 ? (NAME[S[k][0]] || S[k][2]) + ` — un maximum ${S[k][1].meters != null ? 'de mètres' : S[k][1].cal != null ? 'de calories' : S[k][1].time != null ? 'de temps' : 'de répétitions'} sans s’arrêter jusqu’au retour du coureur (≈ ${fmt(Math.round(runSec / 15) * 15)}, objectif de chacun ci-dessous)` : S[k][2]))]
    if (weak.length) notes.push('Points faibles pris en compte : ' + weak.map(st => STATION[st].label).join(', '))
    why = 'Comme en course : on enchaîne course et ateliers, et chacun travaille en même temps.'
  }
  blocks.push({ ex: 'mobility', name: '', sets: 1, rest: 0, w: 'A', target: { time: cool * 60 }, note: 'retour au calme' })
  // Adaptation de chacun pour les formats libres : volume selon le niveau, charges selon le profil
  const usesLoad = blocks.some(b => (b.items || [b]).some(x => ['kbswing', 'goblet', 'farm', 'lunges', 'sbclean', 'wb'].includes(x.ex)))
  targets.forEach(t => {
    const L = []
    if (t.posts) L.push(...t.posts.filter(x => x.goal).map(x => x.name + ' ' + x.goal + (x.k === 'wb' ? ' (' + t.wb.load + ' kg)' : '')))
    else {
      const k = LVL[t.level] || 1; if (k !== 1) L.push('volume × ' + String(k).replace('.', ','))
      if (usesLoad) L.push('kettlebell ' + ({ F: { deb: 8, moy: 12, conf: 16 }, M: { deb: 12, moy: 16, conf: 24 } })[t.sex === 'F' ? 'F' : 'M'][t.level] + ' kg', 'wall ball ' + t.wb.load + ' kg')
    }
    t.lines = ['course ' + fmt(t.pace) + '/km', ...L]
  })
  const intro = `Échauffement ${warm} min · ${format} · retour au calme ${cool} min`
  const tnote = targets.map(t => t.name + ' : ' + t.lines.join(', ')).join(' · ')
  if (blocks[1]) blocks[1] = { ...blocks[1], note: [blocks[1].note, tnote].filter(Boolean).join(' · ') }
  const name = o.name ? String(o.name).slice(0, 40) : title
  return { id, title: name + ' · ' + n + (n > 1 ? ' personnes' : ' personne') + ' · ' + min + ' min', format, intro, why: o.why ? String(o.why).slice(0, 300) : why, blocks, steps, targets, notes: [...new Set(notes)], game }
}
