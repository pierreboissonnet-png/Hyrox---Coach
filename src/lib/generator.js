// Générateur de séance (version 2) : on indique combien on est, la durée, l'objectif et le matériel disponible ;
// l'app propose une séance de groupe (rotation de postes) avec des cibles par personne.
import { STATION, fmt } from './hyrox.js'
import { forceBlocks } from './plan.js'

export const EQUIP = [['ski', 'SkiErg'], ['row', 'Rameur'], ['wb', 'Wall ball'], ['kb', 'Kettlebells'], ['sled', 'Sled'], ['sandbag', 'Sacs lestés'], ['bike', 'Vélo / air bike']]
export const GOALS = [['simu', 'Simulation Hyrox'], ['faibles', 'Points faibles'], ['cardio', 'Cardio'], ['force', 'Force et portés']]
export const LEVELS = [['deb', 'Débutant'], ['moy', 'Intermédiaire'], ['conf', 'Confirmé']]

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

/**
 * o : { people: [{ name, level, sex, weak: [st] }], minutes, goal, equip: [ids], seed }
 * Renvoie { title, format, intro, blocks (séance personnalisée), steps (texte), targets: [{ name, pace, wb }], notes }
 */
export function generateSession(o) {
  const people = (o.people && o.people.length ? o.people : [{ name: 'Moi', level: 'moy' }]).slice(0, 30)
  const n = people.length, min = Math.max(20, Math.min(120, o.minutes || 45)), seed = o.seed || 0
  const S = stations(o.equip || []), notes = []
  const sub = k => { if (S[k][3]) notes.push(S[k][2] + ' : ' + S[k][3]) }
  const warm = 8, cool = 5, main = min - warm - cool
  const targets = people.map(p => { const lv = p.level || 'moy', w = WB[p.sex === 'F' ? 'F' : 'M'][lv]
    return { name: p.name, pace: PACE[lv], wb: { load: w[0], reps: w[1] + ((p.weak || []).includes('wb') ? 5 : 0) }, weak: p.weak || [] } })
  const item = (k, extra) => { const [ex, target] = S[k]; return { ex, name: '', target: { ...target, ...(extra || {}) }, note: '' } }
  const blocks = [{ ex: 'run', name: '', sets: 1, rest: 0, w: 'A', target: { time: warm * 60 }, note: 'échauffement : footing + mobilité' }]
  let title, format, steps = []
  if (o.goal === 'force') {
    title = 'Force et portés'; format = n > 1 ? 'En ateliers, chacun à sa charge' : 'Force'
    blocks.push(...forceBlocks({}, 'developpement', 1).slice(0, 3).map(b => ({ name: '', w: 'A', note: '', ...b })))
    blocks.push({ type: 'group', fmt: 'circuit', rounds: 3, rest: 90, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A', items: [item('farm'), item('push'), item('wb')] })
    ;['farm', 'push', 'wb'].forEach(sub)
    steps = ['Squat, soulevé de terre, rowing : 4 séries chacun', '3 tours : ' + [S.farm[2], S.push[2], S.wb[2]].join(' + ')]
  } else if (o.goal === 'cardio') {
    title = 'Cardio en intervalles'; format = n > 1 ? `Intervalles à ${n}, chacun à son allure` : 'Intervalles'
    const rounds = Math.max(4, Math.round(main / 4))
    blocks.push({ type: 'group', fmt: 'interval', rounds, rest: 60, restItem: 0, minutes: 10, work: 180, target: {}, w: 'A', items: [{ ex: 'run', name: '', target: { time: 180 }, note: 'allure 10 km' }] })
    blocks.push({ type: 'group', fmt: 'emom', rounds: 10, rest: 0, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A', items: [item('ski'), item('row')] })
    ;['ski', 'row'].forEach(sub)
    steps = [`${rounds} × 3 min de course, récup 1 min`, 'EMOM 10 min : ' + S.ski[2] + ' / ' + S.row[2]]
  } else {
    // Simulation ou points faibles : rotation à autant de postes que de personnes (2 à 4), le coureur donne le signal
    const weak = [...new Set(people.flatMap(p => p.weak || []))].filter(st => STATION[st])
    const pool = o.goal === 'faibles' && weak.length ? weak.map(st => ({ ski: 'ski', row: 'row', wb: 'wb', push: 'push', pull: 'push', farm: 'farm', lunge: 'push', burp: 'burp' })[st]).filter(Boolean) : ['ski', 'wb', 'push', 'row', 'farm', 'burp']
    const rot = [...new Set([...pool.slice(seed % Math.max(1, pool.length)), ...pool])]
    const posts = Math.max(1, Math.min(4, n)) - 1   // le poste « course » + les autres
    const chosen = (posts ? rot.slice(0, posts) : rot.slice(0, 2))
    chosen.forEach(sub)
    const runM = n >= 3 ? 600 : 800
    // Durée d'une boucle de course (allure moyenne du groupe) = temps de travail à chaque atelier
    const runSec = Math.round(runM / 1000 * (people.reduce((a, p) => a + PACE[p.level || 'moy'], 0) / n) + 20)
    targets.forEach((t, i) => { t.posts = chosen.map(k => ({ k, name: NAME[S[k][0]] || S[k][2], goal: postGoal(S[k], people[i], runSec) })) })
    const goalsOf = k => targets.map(t => { const g = t.posts.find(x => x.k === k); return g && g.goal ? t.name + ' ' + g.goal : null }).filter(Boolean).join(' · ')
    const per = Math.round((runM / 1000) * 300 / 60 + 1.5)   // minutes par passage
    const rounds = Math.max(2, Math.round(main / (per * Math.max(1, n))) * Math.max(1, Math.min(4, n)))
    title = o.goal === 'faibles' ? 'Points faibles en rotation' : n > 1 ? `Rotation à ${n} postes` : 'Simulation courte'
    format = n > 1 ? `${Math.min(4, n)} postes en même temps : un court, les autres font un maximum à leur atelier ; au retour du coureur, on tourne` : 'Course + ateliers en enchaînement'
    blocks.push({ type: 'group', fmt: 'circuit', rounds: n > 1 ? Math.max(2, Math.round(rounds / Math.min(4, n))) : Math.max(3, Math.round(main / 9)), rest: n > 1 ? 0 : 90, restItem: 0, minutes: 10, work: 40, target: {}, w: 'A',
      items: [{ ex: 'run', name: '', target: { meters: runM }, note: n > 1 ? 'au retour du coureur : tout le monde tourne' : 'allure course' }, ...chosen.map(k => n > 1 ? { ...item(k), target: S[k][1].time != null ? { time: runSec } : {}, note: 'en continu jusqu’au retour du coureur' + (goalsOf(k) ? ' · objectifs : ' + goalsOf(k) : '') } : item(k))] })
    // Pendant que l'un court, les autres ne s'arrêtent pas : ils enchaînent leur poste en boucle (≈ x fois)
    steps = [`Course ${runM} m` + (n > 1 ? ' — à son retour, tout le monde change de poste' : ''),
      ...chosen.map(k => (n > 1 ? (NAME[S[k][0]] || S[k][2]) + ` — un maximum ${S[k][1].meters != null ? 'de mètres' : S[k][1].cal != null ? 'de calories' : S[k][1].time != null ? 'de temps' : 'de répétitions'} sans s’arrêter jusqu’au retour du coureur (≈ ${fmt(Math.round(runSec / 15) * 15)}, objectif de chacun ci-dessous)` : S[k][2]))]
    if (weak.length) notes.push('Points faibles pris en compte : ' + weak.map(st => STATION[st].label).join(', '))
  }
  blocks.push({ ex: 'mobility', name: '', sets: 1, rest: 0, w: 'A', target: { time: cool * 60 }, note: 'retour au calme' })
  const intro = `Échauffement ${warm} min · ${format} · retour au calme ${cool} min`
  // Cibles écrites dans la séance (visibles pendant le chrono)
  const tnote = targets.map(t => `${t.name} : ${fmt(t.pace)}/km, wall ball ${t.wb.load} kg` + (t.posts ? '' : ` × ${t.wb.reps}`)).join(' · ')
  if (blocks[1]) blocks[1] = { ...blocks[1], note: [blocks[1].note, tnote].filter(Boolean).join(' · ') }
  return { title: title + ' · ' + n + (n > 1 ? ' personnes' : ' personne') + ' · ' + min + ' min', format, intro, blocks, steps, targets, notes: [...new Set(notes)] }
}
