// Export d'une séance vers Strava (type « Hybrid Racing ») : fichier TCX avec un tour par segment
// (courses, Rox, ateliers ou étapes d'une séance spécifique) et la fréquence cardiaque de l'athlète,
// plus un titre et une description lisibles. Utilisé par la fonction serveur « strava » (outils/build-strava.mjs).
import { SEGS, STATION, fmt } from './hyrox.js'
import { normData, split, runKm } from './session.js'
import { stepLabel } from './custom.js'

const KIND = { course: 'Course', simulation: 'Simulation', entrainement: 'Entraînement' }
/** Étiquette Strava (Race / Simulation / Training) selon le type de séance */
export const stravaTag = kind => kind === 'course' ? 'Race' : kind === 'simulation' ? 'Simulation' : 'Training'

const iso = ms => new Date(Math.round(ms)).toISOString().replace(/\.\d{3}Z$/, 'Z')
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Tours de la séance : [{ label, s (ms depuis le départ), e, km }] */
export function stravaLaps(s) {
  const d = s.data || {}
  if (d.format === 'custom') {
    return (d.steps || []).filter(x => x.s != null && x.e != null && x.e > x.s)
      .map(x => ({ label: stepLabel(x), s: x.s, e: x.e, km: x.ex === 'run' && x.done && x.done.meters ? x.done.meters / 1000 : 0 }))
  }
  const n = normData(d), out = []
  SEGS.forEach((g, i) => {
    const t = split(n, i); if (t == null) return
    const e = n.cp[i], st = e - t * 1000
    out.push({ label: g.type === 'st' ? STATION[g.id].label : g.label, s: st, e, km: g.type === 'run' ? runKm(n, g.id) : 0, type: g.type })
  })
  return out
}

/** Fichier TCX : un tour par segment, points toutes les 5 s (FC si disponible), distance cumulée */
export function buildTcx(s, hr) {
  const d = s.data || {}, t0 = Number(d.startedAt)
  const laps = stravaLaps(s)
  if (!t0 || !laps.length) return null
  // FC : { t: [s depuis le départ], bpm: [] } (+ décalage éventuel)
  const H = []
  if (hr && Array.isArray(hr.t)) { const off = Number(hr.offset_s) || 0; hr.t.forEach((x, k) => { const v = hr.bpm[k]; if (v > 25 && v < 250) H.push([(x + off) * 1000, v]) }) }
  H.sort((a, b) => a[0] - b[0])
  let hi = 0
  const hrAt = ms => { while (hi + 1 < H.length && H[hi + 1][0] <= ms) hi++; const p = H[hi]; return p && Math.abs(p[0] - ms) <= 15000 ? Math.round(p[1]) : null }
  let dist = 0
  const lapXml = laps.map(L => {
    const dur = (L.e - L.s) / 1000, m = (L.km || 0) * 1000
    const pts = []
    for (let x = L.s; x <= L.e; x += 5000) pts.push(x)
    if (pts[pts.length - 1] !== L.e) pts.push(L.e)
    const startDist = dist
    const tp = pts.map(x => {
      const hrv = H.length ? hrAt(x) : null
      const dd = startDist + (dur > 0 ? m * (x - L.s) / (L.e - L.s) : 0)
      return `<Trackpoint><Time>${iso(t0 + x)}</Time><DistanceMeters>${dd.toFixed(1)}</DistanceMeters>${hrv ? `<HeartRateBpm><Value>${hrv}</Value></HeartRateBpm>` : ''}</Trackpoint>`
    }).join('')
    dist += m
    const inLap = H.filter(p => p[0] >= L.s && p[0] <= L.e).map(p => p[1])
    const avg = inLap.length ? Math.round(inLap.reduce((a, b) => a + b, 0) / inLap.length) : null, max = inLap.length ? Math.round(Math.max(...inLap)) : null
    return `<Lap StartTime="${iso(t0 + L.s)}"><TotalTimeSeconds>${dur.toFixed(1)}</TotalTimeSeconds><DistanceMeters>${m.toFixed(1)}</DistanceMeters>`
      + (avg ? `<AverageHeartRateBpm><Value>${avg}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${max}</Value></MaximumHeartRateBpm>` : '')
      + `<Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Notes>${esc(L.label)}</Notes><Track>${tp}</Track></Lap>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Other"><Id>${iso(t0 + laps[0].s)}</Id>${lapXml}<Creator xsi:type="Device_t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Name>Hyrox Coach</Name></Creator></Activity></Activities></TrainingCenterDatabase>`
}

/** Titre et description de l'activité Strava */
export function stravaText(s, plan, partner) {
  const laps = stravaLaps(s)
  const total = laps.length ? (laps[laps.length - 1].e - laps[0].s) / 1000 : 0
  const lines = [`Hyrox Coach · ${KIND[s.kind] || 'Séance'}${partner ? ' en duo avec ' + partner : ''}`, `Temps total ${fmt(total)}`]
  if ((s.data || {}).format !== 'custom') {
    const planTot = plan ? SEGS.reduce((a, g) => a + (+plan.obj[g.id] || 0), 0) : 0
    if (planTot) { const diff = total - planTot; lines[1] += ` (plan ${fmt(planTot)}, ${diff > 0.5 ? '+' : diff < -0.5 ? '−' : '±'}${fmt(Math.abs(diff))})` }
    const runs = laps.filter(x => x.type === 'run').map(x => fmt((x.e - x.s) / 1000))
    const st = laps.filter(x => x.type === 'st').map(x => x.label + ' ' + fmt((x.e - x.s) / 1000))
    const rox = laps.filter(x => x.type === 'rox').reduce((a, x) => a + (x.e - x.s) / 1000, 0)
    if (runs.length) lines.push('Courses : ' + runs.join(' · '))
    if (st.length) lines.push('Ateliers : ' + st.join(' · '))
    if (rox) lines.push('Roxzone ' + fmt(rox))
  } else {
    lines.push(laps.map(x => x.label + ' ' + fmt((x.e - x.s) / 1000)).slice(0, 12).join(' · '))
  }
  return { name: s.name || 'Hyrox', description: lines.join('\n') }
}
