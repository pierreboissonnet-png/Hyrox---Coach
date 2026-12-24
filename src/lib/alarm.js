// Réveil personnalisé (version 2.2) : désactivé par défaut, l'utilisateur l'active et choisit ses jours
// (une heure par jour de la semaine). Sur l'iPhone (iOS 26, AlarmKit), le réveil sonne même en silencieux :
// clairon (ou son doux) puis phrase du coach dite par une voix française d'iOS, préparée la veille.
// Option « sommeil léger » : la montre vibre au meilleur moment dans les 30 min avant l'heure.
import { wakeLine } from './tone.js'

export const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
export const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
export const DEFAULT_ALARM = { on: false, days: { 0: '06:45', 1: '06:45', 2: '06:45', 3: '06:45', 4: '06:45', 5: null, 6: null }, smart: true, window: 30, sound: 'clairon', phrase: true, voice: 'thomas' }
export const alarmOf = settings => ({ ...DEFAULT_ALARM, ...((settings && settings.alarm) || {}), days: { ...DEFAULT_ALARM.days, ...(((settings && settings.alarm) || {}).days || {}) } })

const iso = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
/** Prochaines sonneries (au plus n), à partir de maintenant : [{ date: Date, iso, wd (0 = lundi), hm }] */
export function nextAlarms(cfg, n = 7, now = new Date()) {
  const out = []
  if (!cfg || !cfg.on) return out
  for (let k = 0; k < 15 && out.length < n; k++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k), wd = (d.getDay() + 6) % 7, hm = cfg.days[wd]
    if (!hm) continue
    const [h, m] = hm.split(':').map(Number); d.setHours(h, m, 0, 0)
    if (d.getTime() > now.getTime() + 60e3) out.push({ date: d, iso: iso(d), wd, hm })
  }
  return out
}
/** Heure de coucher conseillée pour dormir `target` minutes avant la prochaine sonnerie (+ 15 min d'endormissement) */
export function bedtimeFor(next, target = 480) {
  if (!next) return null
  const b = new Date(next.date.getTime() - (target + 15) * 6e4)
  return String(b.getHours()).padStart(2, '0') + ':' + String(b.getMinutes()).padStart(2, '0')
}

/**
 * Phrase de chaque sonnerie : séance prévue ce jour-là, J-X de la course, ton du coach.
 * c : { days: [{date, title, min, key}], race: {name, race_date}, tone, soft }
 */
export function alarmPhrase(a, c) {
  const L = (c.days || []).filter(d => d.date === a.iso), main = L.find(d => d.key !== 'repos') || L[0]
  const days = c.race ? Math.round((Date.parse(c.race.race_date + 'T12:00:00') - Date.parse(a.iso + 'T12:00:00')) / 864e5) : null
  return wakeLine(c.tone, { session: main && main.key !== 'repos' ? main.title : null, min: main && main.min, rest: !!(main && main.key === 'repos'), race: c.race && c.race.name, days, soft: c.soft }, a.date.getDate())
}
/** Titre affiché sur l'écran verrouillé */
export const alarmTitle = (tone, soft) => soft ? 'Bonjour' : ({ sergent: 'Debout, feignasse !', exigeant: 'Debout.', motivant: 'Debout, champion !', bienveillant: 'Bonjour !' })[tone] || 'Réveil'
