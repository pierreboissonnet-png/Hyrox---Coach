// Formats de course (version 2) : Hyrox, course à pied, trail, course à obstacles (Spartan, dont Hurricane Heat),
// fitness racing et format libre. Chaque format décrit ses épreuves, les exercices pour s'y préparer et
// le type de semaine d'entraînement utilisé par le plan (lib/plan.js).

export const SPORTS = [
  { id: 'hyrox', label: 'Hyrox', sub: 'solo · duo · relais' },
  { id: 'run', label: 'Course à pied', sub: '5 km → marathon' },
  { id: 'trail', label: 'Trail', sub: 'distance et D+' },
  { id: 'ocr', label: 'Obstacles', sub: 'Spartan et autres OCR' },
  { id: 'fitness', label: 'Fitness racing', sub: 'formats à ateliers' },
  { id: 'libre', label: 'Format libre', sub: 'mes épreuves' },
]

export const VARIANTS = {
  run: [
    { id: '5k', label: '5 km', km: 5 }, { id: '10k', label: '10 km', km: 10 },
    { id: 'semi', label: 'Semi', km: 21.1 }, { id: 'marathon', label: 'Marathon', km: 42.2 },
  ],
  ocr: [
    { id: 'sprint', label: 'Sprint', sub: '5 km · 20 obst.', km: 5, obst: 20 },
    { id: 'super', label: 'Super', sub: '10 km · 25', km: 10, obst: 25 },
    { id: 'beast', label: 'Beast', sub: '21 km · 30', km: 21, obst: 30 },
    { id: 'ultra', label: 'Ultra', sub: '50 km · 60', km: 50, obst: 60 },
    { id: 'stadion', label: 'Stadion', sub: 'stade', km: 5, obst: 20 },
    { id: 'strail', label: 'Trail', sub: 'sans obstacle', km: 10, obst: 0 },
    { id: 'hh4', label: 'HH4', sub: '4 heures', hh: 4 },
    { id: 'hh12', label: 'HH12', sub: '12 heures', hh: 12 },
    { id: 'hh24', label: 'HH24', sub: '24 heures', hh: 24 },
    { id: 'autre', label: 'Autre OCR', sub: 'Mud Day, Tough Mudder…' },
  ],
}

const OCR_EVENTS = [
  ['Corde à grimper', 'tractions, technique du pied'],
  ['Lancer de javelot', 'répétitions de lancer'],
  ['Barres suspendues', 'suspension, grip'],
  ['Port de seau / sac', 'farmer carry, sandbag'],
  ['Murs à franchir', 'pliométrie, tractions'],
  ['Ramper sous filets', 'bear crawl, gainage'],
  ['Pénalité', '30 burpees en série'],
]
const HH_EVENTS = [
  ['Marche lestée longue', 'rucking, durée en hausse chaque semaine'],
  ['Portés en équipe', 'sandbag, farmer carry, bear crawl'],
  ['Volume au poids du corps', 'burpees, squats, pompes en séries longues'],
  ['Obstacles Spartan', 'grip, corde, murs'],
  ['Nuit, froid, eau', 'sorties de nuit, test du matériel'],
  ['Tenir des heures', 'manger et boire en effort'],
]

/** Fiche du format : titre, résumé, épreuves [[épreuve, préparation]], conseil de bloc spécifique, type de plan */
export function formatInfo(r) {
  const sport = (r && r.sport) || 'hyrox', v = r && r.variant
  if (sport === 'ocr') {
    const V = (VARIANTS.ocr.find(x => x.id === v) || VARIANTS.ocr[0])
    if (V.hh) return { sport, plan: 'hh', title: 'Spartan Hurricane Heat ' + V.hh + ' h', summary: 'Par équipe · parcours inconnu · sac à dos porté ' + V.hh + ' h · matériel imposé · autonomie en eau et nourriture',
      events: HH_EVENTS, tip: `Bloc spécifique : 1 longue marche lestée, 1 séance portés + burpees, 1 sortie de nuit par semaine ; une répétition de ${Math.max(2, Math.round(V.hh / 2))} h avec le matériel complet un mois avant.` }
    if (v === 'strail') return { sport, plan: 'trail', title: 'Spartan Trail', summary: 'Trail sans obstacle · dénivelé', events: [['Montées', 'côtes, marche active'], ['Descentes', 'renfo excentrique, proprioception']], tip: 'Sorties longues en nature et côtes.' }
    if (v === 'autre') return { sport, plan: 'ocr', title: 'Course à obstacles', summary: 'Obstacles, boue, portés', events: OCR_EVENTS.slice(0, 6), tip: 'Grip, portés et course en terrain varié.' }
    return { sport, plan: 'ocr', title: 'Spartan ' + V.label, summary: `${V.km} km · ${V.obst} obstacles · obstacle raté = 30 burpees`, events: OCR_EVENTS,
      tip: 'Chaque semaine du bloc spécifique : 1 sortie trail avec dénivelé, 1 séance grip et portés, 1 circuit obstacles + burpees.' }
  }
  if (sport === 'run') { const V = VARIANTS.run.find(x => x.id === v) || VARIANTS.run[1]
    return { sport, plan: 'run', title: 'Course ' + V.label, summary: V.km + ' km', events: [['Allure', 'séances au seuil et allure cible'], ['Endurance', 'sortie longue hebdomadaire'], ['Vitesse', 'fractionné court (VMA)']], tip: V.km >= 21 ? 'La sortie longue monte progressivement jusqu’à ' + (V.km > 30 ? '2 h 30' : '1 h 45') + '.' : 'Une séance de VMA et une au seuil par semaine.' } }
  if (sport === 'trail') return { sport, plan: 'trail', title: 'Trail' + (r && r.km ? ' ' + r.km + ' km' : ''), summary: [r && r.km ? r.km + ' km' : null, r && r.dplus ? r.dplus + ' m D+' : null].filter(Boolean).join(' · ') || 'distance et dénivelé', events: [['Montées', 'côtes, marche active, bâtons'], ['Descentes', 'renfo excentrique, proprioception'], ['Durée', 'sortie longue en nature']], tip: 'Côtes chaque semaine et une sortie longue avec dénivelé.' }
  if (sport === 'fitness') return { sport, plan: 'hyrox', title: 'Fitness racing', summary: 'Course + ateliers', events: [['Ateliers', 'selon le règlement de l’épreuve'], ['Course', 'compromised running']], tip: 'Même préparation qu’un Hyrox, adaptée aux ateliers de l’épreuve.' }
  if (sport === 'libre') return { sport, plan: 'hyrox', title: 'Format libre', summary: (r && r.notes) || 'Vos épreuves', events: [], tip: 'Décrivez vos épreuves dans les notes de la course.' }
  return { sport: 'hyrox', plan: 'hyrox', title: 'Hyrox', summary: '8 × 1 km + 8 ateliers', events: [], tip: '' }
}

/** Libellé court du type de course (listes) */
export function sportLabel(r) {
  const sport = (r && r.sport) || 'hyrox'
  if (sport === 'hyrox') return null
  const V = (VARIANTS[sport] || []).find(x => x.id === r.variant)
  if (sport === 'ocr') return V ? (V.hh ? 'Hurricane Heat ' + V.hh + ' h' : V.id === 'autre' ? 'Course à obstacles' : 'Spartan ' + V.label) : 'Course à obstacles'
  return (SPORTS.find(s => s.id === sport) || {}).label + (V ? ' · ' + V.label : '')
}
/** Le chrono Hyrox (8 courses + 8 ateliers) n'a de sens que pour Hyrox / fitness racing */
export const isHyroxLike = r => !r || !r.sport || r.sport === 'hyrox' || r.sport === 'fitness'
