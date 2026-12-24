// Rappels intelligents en notification (version 2, app iPhone / Android) : au plus une notification utile par jour,
// recalculée à chaque ouverture de l'app. Sur le site web, les rappels restent dans l'Accueil.
import { LocalNotifications } from '@capacitor/local-notifications'
import { isNative } from './native.js'

const IDS = [101, 102, 103, 104, 105]
const at = (iso, h, m = 0) => { const d = new Date(iso + 'T12:00:00'); d.setHours(h, m, 0, 0); return d }
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

/** o : { today, plan: { title, done } | null, race: { name, race_date } | null, testDue: bool, tone, weekly: { title, body } } */
export function reminderList(o) {
  const L = [], now = Date.now(), sgt = o.tone === 'sergent'
  if (o.plan && !o.plan.done) L.push({ id: 101, title: sgt ? 'Debout, soldat !' : 'Ta séance du jour t’attend', body: o.plan.title, at: at(o.today, 18) })
  if (o.race) {
    L.push({ id: 102, title: 'Demain : ' + o.race.name, body: sgt ? 'Sac prêt, couché tôt. Pas de discussion.' : 'Prépare tes affaires, hydrate-toi et couche-toi tôt.', at: at(addDays(o.race.race_date, -1), 19) })
    L.push({ id: 103, title: 'J-7 : ' + o.race.name, body: 'Semaine d’affûtage : on garde l’intensité, on baisse le volume.', at: at(addDays(o.race.race_date, -7), 9) })
  }
  if (o.testDue) { const d = new Date(); const sat = addDays(o.today, (6 - d.getDay() + 7) % 7 || 7); L.push({ id: 104, title: 'Test de niveau conseillé', body: 'Il recalcule tes objectifs et la projection de ta prochaine course.', at: at(sat, 9, 30) }) }
  // Bilan du dimanche à 19 h (texte préparé par l'accueil)
  if (o.weekly) { const d = new Date(); const sun = addDays(o.today, (7 - d.getDay()) % 7); L.push({ id: 105, title: o.weekly.title, body: o.weekly.body, at: at(sun, 19) }) }
  return L.filter(x => x.at.getTime() > now + 60e3)
}

export async function scheduleReminders(o, enabled) {
  if (!isNative()) return
  try {
    await LocalNotifications.cancel({ notifications: IDS.map(id => ({ id })) })
    if (!enabled) return
    let p = await LocalNotifications.checkPermissions()
    if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await LocalNotifications.requestPermissions()
    if (p.display !== 'granted') return
    const L = reminderList(o)
    if (L.length) await LocalNotifications.schedule({ notifications: L.map(x => ({ id: x.id, title: x.title, body: x.body, schedule: { at: x.at, allowWhileIdle: true } })) })
  } catch (_) { /* module absent (ancienne app) : rien */ }
}
