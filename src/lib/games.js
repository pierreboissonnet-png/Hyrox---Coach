// Séances ludiques : jeu de cartes virtuel, dés et roue aléatoire (sans jeu de cartes physique)
export const SUITS = [['♥', 'Cœur', true], ['♠', 'Pique', false], ['♦', 'Carreau', true], ['♣', 'Trèfle', false]]
export const VALUES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const VNAME = { A: 'as', J: 'valet', Q: 'dame', K: 'roi' }
export const JOKER_DEFAULT = '200 m de course pour tout le monde'

/** Générateur pseudo-aléatoire déterministe (tests) ou Math.random */
export function rngOf(seed) {
  if (seed == null) return Math.random
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
/** Paquet mélangé (Fisher-Yates) : 52 cartes + jokers */
export function newDeck(jokers = 2, rng = Math.random) {
  const d = []
  SUITS.forEach((_, s) => VALUES.forEach(v => d.push({ s, v })))
  for (let k = 0; k < jokers; k++) d.push({ joker: true, k })
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]] }
  return d
}
/** Nombre donné par une carte : as = 11, figures = 10 (règle du générateur) */
export const cardValue = c => c.joker ? 0 : c.v === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.v) ? 10 : +c.v
export const cardName = c => c.joker ? 'Joker' : (VNAME[c.v] ? VNAME[c.v][0].toUpperCase() + VNAME[c.v].slice(1) : c.v) + ' de ' + SUITS[c.s][1].toLowerCase()

// Unités : la valeur devient des répétitions, des calories, des mètres (× 10) ou des secondes (× 5)
const UNIT_HINT = [[/ski|rameur|row|air ?bike|vélo/i, 'cal'], [/course|run|sled|fente|lunge|farmer|portés/i, 'm'], [/planche|plank|hollow|chaise|gainage/i, 's']]
export const unitOf = name => (UNIT_HINT.find(([re]) => re.test(name)) || [0, 'reps'])[1]
export function amount(n, u) {
  if (u === 'm') return { n: n * 10, txt: n * 10 + ' m' }
  if (u === 's') return { n: n * 5, txt: n * 5 + ' s' }
  if (u === 'cal') return { n, txt: n + ' cal' }
  return { n, txt: String(n) }
}
const lower = s => s && !/^[A-Z]{2}/.test(s) ? s[0].toLowerCase() + s.slice(1) : s
/** Ce qu'il faut faire pour une carte, selon la correspondance couleur → mouvement */
export function cardTask(c, moves, joker = JOKER_DEFAULT) {
  if (c.joker) return { text: joker, joker: true }
  const m = moves[c.s] || { name: 'Burpees', u: 'reps' }, a = amount(cardValue(c), m.u || unitOf(m.name))
  return { text: (m.u || unitOf(m.name)) === 'reps' ? a.txt + ' ' + lower(m.name) : a.txt + ' · ' + m.name, move: m.name, n: a.n, u: m.u || unitOf(m.name) }
}

/** Mouvements par défaut et lecture du bloc « Jeu de cartes : ♥ Burpees · ♠ … » du générateur */
export const DEFAULT_MOVES = [{ name: 'Burpees', u: 'reps' }, { name: 'Kettlebell swings', u: 'reps' }, { name: 'Goblet squats', u: 'reps' }, { name: 'Mountain climbers', u: 'reps' }]
export function movesFromText(txt) {
  const out = DEFAULT_MOVES.map(m => ({ ...m }))
  String(txt || '').replace(/^.*?:\s*/, '').split('·').forEach(p => {
    const t = p.trim(), s = SUITS.findIndex(([g]) => t.startsWith(g))
    if (s >= 0) { const name = t.slice(1).trim(); if (name) out[s] = { name, u: unitOf(name) } }
  })
  return out
}

/** Dés : faces 1 à 6 → mouvement ; dé de quantité × multiplicateur */
export const DEFAULT_FACES = ['Burpees', 'Wall balls', 'SkiErg', 'Kettlebell swings', 'Fentes', 'Joker : au choix']
export const rollDie = (rng = Math.random, sides = 6) => 1 + Math.floor(rng() * sides)
export function diceTask(a, b, faces = DEFAULT_FACES, mult = 5) {
  const name = faces[a - 1] || 'Burpees', u = unitOf(name), base = b * mult
  const q = u === 'cal' ? base : u === 'm' ? base * 2 : u === 's' ? base * 2 : base
  const txt = u === 'cal' ? q + ' cal' : u === 'm' ? q + ' m' : u === 's' ? q + ' s' : String(q)
  if (/joker/i.test(name)) return { text: q + ' répétitions du mouvement de votre choix', move: 'Au choix', n: q, u: 'reps', joker: true }
  return { text: u === 'reps' ? txt + ' ' + lower(name) : txt + ' · ' + name, move: name, n: q, u }
}

/** Roue : tirage pondéré, une case déjà sortie devient plus rare (poids 1 / (1 + nb de sorties)) */
export const DEFAULT_WHEEL = ['20 wall balls', '10 burpees', '400 m course', 'JOKER', '15 cal SkiErg', '1 min planche', '15 KB swings', 'Repos 1 min']
export function spinWheel(items, counts = {}, rng = Math.random) {
  const w = items.map((x, i) => 1 / (1 + (counts[i] || 0))), tot = w.reduce((a, b) => a + b, 0)
  let r = rng() * tot
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i }
  return w.length - 1
}
/** Rotation finale de la roue (degrés) pour que la case i s'arrête sous la flèche (en haut) */
export const wheelAngle = (i, n, from = 0, turns = 5) => { const target = 360 - (i + 0.5) * 360 / n, base = from - (from % 360); return base + turns * 360 + target }

/** Totaux par mouvement d'une liste de tirages {move, n, u} */
export function tally(log) {
  const t = {}
  log.forEach(x => { if (!x.move || !x.n) return; const k = x.move + '|' + (x.u || 'reps'); t[k] = (t[k] || 0) + x.n })
  return Object.entries(t).map(([k, n]) => { const [move, u] = k.split('|'); return { move, u, n, txt: (u === 'm' ? n + ' m' : u === 's' ? n + ' s' : u === 'cal' ? n + ' cal' : n) + ' ' + (u === 'reps' ? lower(move) : '· ' + move) } }).sort((a, b) => b.n - a.n)
}
/** Joueur dont c'est le tour (« chacun son tour ») */
export const turnOf = (players, k) => players && players.length ? players[k % players.length] : null

const KEY = 'hx-games-cfg'
export function saveGameCfg(cfg) { try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch {} }
export function loadGameCfg() { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
