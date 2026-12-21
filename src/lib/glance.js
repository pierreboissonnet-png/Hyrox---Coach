// Données des widgets iPhone et complications Apple Watch (voir ios/App/HyroxWidget/HXGlance.swift)
const mondayOf = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10) }
/** o : { today, race, raceType, goal, tp (useTodayPlan), planned: [noms des séances prévues aujourd'hui], rhr: { v, avg }, forme } */
export function glanceOf(o) {
  const mon = mondayOf(o.today)
  const race = o.race ? { name: o.race.name || 'Course', date: String(o.race.race_date || '').slice(0, 10), type: o.raceType || '', goal: o.goal || '' } : null
  const days = []
  if (o.tp) {
    for (const w of [o.tp.week, o.tp.weekNext].filter(Boolean))
      for (const d of w.days || []) {
        if (d.date < mon) continue   // toute la semaine en cours (widget « Ma semaine »)
        const rest = d.key === 'repos'
        days.push({ date: d.date, title: d.title || (rest ? 'Repos' : 'Séance'), detail: rest ? '' : (d.min ? d.min + ' min' : ''), rest, done: !rest && !!(o.tp.doneOn && o.tp.doneOn(d.date)) })
      }
  }
  // Séance programmée aujourd'hui (coach, duo…) : elle passe devant la séance du plan
  if (o.planned && o.planned.length) days.unshift(...o.planned.map(n => ({ date: o.today, title: n, detail: 'Prévue aujourd’hui', rest: false, done: false })))
  const g = { race, days: days.slice(0, 30) }
  if (o.rhr && o.rhr.v) { g.rhr = Math.round(o.rhr.v); if (o.rhr.avg) g.rhrAvg = Math.round(o.rhr.avg) }
  if (o.forme) g.forme = o.forme
  return g
}
