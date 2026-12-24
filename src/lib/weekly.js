// Bilan de la semaine (version 2.2) : séances faites (et prévues), temps d'entraînement, sommeil, prochaine course,
// et ce qui attend la semaine suivante. Affiché à l'accueil le dimanche et le lundi, et en notification le dimanche à 19 h.
import { fmtH } from './sleep.js'

const mondayOf = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10) }
const add = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

/**
 * o : { today, sessions (réalisées, les miennes), durOf (s → secondes), sleep (entrées), planned: { done, total },
 *       nextWeek: [{ title }], race: { name, days }, tone }
 * Le dimanche : la semaine en cours ; le lundi : la semaine précédente.
 */
export function weeklyReport(o) {
  const wd = (new Date(o.today + 'T12:00:00').getDay() + 6) % 7
  const mon = wd === 0 ? add(mondayOf(o.today), -7) : mondayOf(o.today), sun = add(mon, 6)
  const S = (o.sessions || []).filter(s => s.session_date >= mon && s.session_date <= sun)
  const sec = S.reduce((a, s) => a + (o.durOf ? o.durOf(s) : 0), 0)
  const N = (o.sleep || []).filter(e => e.day > mon && e.day <= add(sun, 1) && e.data && e.data.asleep > 0)
  const sleepAvg = N.length ? N.reduce((a, e) => a + e.data.asleep, 0) / N.length : null
  const p = o.planned || null
  const head = { sergent: S.length >= (p ? p.total : 3) ? 'Semaine validée, soldat. Pas de quoi pavoiser.' : 'Semaine incomplète. On en reparle à l’inspection.',
    motivant: S.length ? 'Belle semaine, continue comme ça !' : 'Nouvelle semaine, nouveau départ !', exigeant: S.length >= (p ? p.total : 3) ? 'Le plan est tenu.' : 'Le plan n’est pas tenu.',
    bienveillant: 'Voici ta semaine, en douceur.', classique: 'Bilan de la semaine.' }[o.tone] || 'Bilan de la semaine.'
  const lines = [
    `${S.length} séance${S.length > 1 ? 's' : ''}${p && p.total ? ' sur ' + p.total + ' prévues' : ''}${sec ? ' · ' + fmtH(sec / 60) + ' d’entraînement' : ''}`,
    sleepAvg != null ? `Sommeil moyen ${fmtH(sleepAvg)}${sleepAvg < 420 ? ' : vise 7 h 30' : ''}` : null,
    o.race && o.race.days != null && o.race.days >= 0 ? `${o.race.name} dans ${o.race.days} jour${o.race.days > 1 ? 's' : ''}` : null,
    o.nextWeek && o.nextWeek.length ? `La semaine prochaine : ${o.nextWeek.length} séance${o.nextWeek.length > 1 ? 's' : ''} (${o.nextWeek.slice(0, 3).map(d => d.title).join(', ')}${o.nextWeek.length > 3 ? '…' : ''})` : null,
  ].filter(Boolean)
  return { mon, sun, n: S.length, sec, sleepAvg, head, lines, show: wd === 6 || wd === 0 }
}
