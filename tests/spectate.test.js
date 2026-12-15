import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eta, splitRows, workShare, zoneTimes, recovery, encAllowed, encBanner, progress } from '../src/lib/spectate.js'
import { normPlan, SEGS } from '../src/lib/hyrox.js'
import { emptyData } from '../src/lib/session.js'

const plan = normPlan({ obj: Object.fromEntries(SEGS.map(g => [g.id, g.type === 'run' ? 300 : g.type === 'st' ? 240 : 30])) })
const T0 = 1_800_000_000_000

test('spectateur : arrivée estimée = plan au départ, corrigée du rythme ensuite', () => {
  const d = emptyData(1); d.startedAt = T0
  const e0 = eta(d, plan, T0)
  assert.equal(Math.round(e0.total), e0.planTotal)
  // course 1 faite en 330 s au lieu de 300 (+10 %) : les déplacements restants sont projetés 10 % plus lents
  d.cp[0] = 330_000
  const e1 = eta(d, plan, T0 + 331_000)
  assert.ok(e1.total > e0.planTotal + 30, 'plus lent que le plan : ' + e1.total)
  assert.ok(e1.spread > 10 && e1.spread < 300)
  assert.equal(e1.proj[0], 330)
  // terminé : temps réel
  SEGS.forEach((g, i) => { d.cp[i] = (i + 1) * 100_000 })
  const e2 = eta(d, plan, T0 + 1e7)
  assert.ok(e2.done); assert.equal(e2.total, SEGS.length * 100); assert.equal(e2.spread, 0)
})

test('spectateur : temps par segment, Roxzone à part, partage du travail', () => {
  const d = emptyData(1); d.startedAt = T0
  d.cp[0] = 290_000; d.cp[1] = 320_000; d.cp[2] = 560_000
  d.relays.ski = [{ w: 'A', s: 320_000, e: 350_000 }, { w: 'B', s: 350_000, e: 410_000 }]
  const { rows, rox } = splitRows(d, plan, eta(d, plan, T0 + 600_000))
  assert.equal(rows[0].t, 290); assert.equal(rows[0].diff, -10); assert.equal(rows[0].kmh, 12.4)
  assert.equal(rows[1].id, 'ski'); assert.equal(rows[1].t, 240); assert.equal(rox, 30)
  assert.ok(rows[2].est > 560, 'cumul estimé de la course 2')
  const w = workShare(d); assert.equal(w.pA, 33); assert.equal(w.relays, 2)
  assert.equal(progress(d).stations, 1)
})

test('spectateur : zones et récupération', () => {
  const t = [], bpm = []
  for (let k = 0; k <= 120; k++) { t.push(300 + k); bpm.push(k < 60 ? 175 : 150) }
  const z = zoneTimes({ t, bpm }, [0, 120, 135, 150, 165])
  assert.equal(z[4], 60); assert.equal(z[3], 60)
  const d = emptyData(1); d.relays.ski = [{ w: 'B', s: 345_000, e: 400_000 }]
  assert.equal(recovery({ t, bpm }, d, 'A'), -25)
})

test('encouragements : seulement en course ou en pause, jamais au travail', () => {
  const now = T0 + 600_000
  const base = { k: '3:1:1', t0: T0, ph: 'st' }
  assert.equal(encAllowed({ ...base, ph: 'run', rel: null }, 'A', now, 0), true)
  assert.equal(encAllowed({ ...base, ph: 'rox', rel: null }, 'A', now, 0), false)
  assert.equal(encAllowed({ ...base, rel: { w: 'A', s: now - 10_000, T: 30 } }, 'A', now, 0), false)        // au travail
  assert.equal(encAllowed({ ...base, rel: { w: 'B', s: now - 10_000, T: 30 } }, 'A', now, 0), true)         // en pause
  assert.equal(encAllowed({ ...base, rel: { w: 'B', s: now - 25_000, T: 30 } }, 'A', now, 0), false)        // 5 s avant le changement
  assert.equal(encAllowed({ ...base, ph: 'run' }, 'A', now, now - 4000), false)                               // juste après un appui
  assert.equal(encAllowed({ k: 'start', ph: 'run' }, 'A', now, 0), false)
  const b = encBanner([{ id: 1, name: 'Marine', body: 'Go 💪' }, { id: 2, name: 'Julie' }, { id: 3, name: 'Tom' }, { id: 4, name: 'Marine' }])
  assert.equal(b.title, "Marine t'encourage"); assert.equal(b.more, '+ Julie et 1 autre'); assert.deepEqual(b.ids, [1, 2, 3, 4])
})

test('montre : tours de piste pointés avec l’objectif du tour, rappel de consigne du relais', async () => {
  const { hyroxView, applyTap } = await import('../src/lib/live.js')
  const { actions } = await import('../src/lib/session.js')
  const p = normPlan({ obj: { r1: 391 }, laps: { r1: [339, 482, 482] }, strat: { ski: { u: 's', tot: 60, trans: 2, t: [{ a: 0, b: 30, w: 'A', n: '1:50/500' }, { a: 30, b: 60, w: 'B', n: '1:45/500' }] } } })
  const who = w => (w === 'A' ? 'Pierre' : 'Laurent')
  const d = emptyData(1); d.startedAt = T0
  let cur = hyroxView({}, d, p, who, true, actions)
  assert.equal(cur.view.btn[0].id, 'lap'); assert.equal(cur.view.title, 'Course 1 · tour 1/3'); assert.equal(cur.view.segT, 102)
  let d2 = applyTap(cur, d, cur.view.k + '|lap', T0 + 100_000)
  cur = hyroxView({}, d2, p, who, true, actions)
  assert.equal(cur.view.title, 'Course 1 · tour 2/3'); assert.equal(cur.view.seg0, T0 + 100_000); assert.equal(cur.view.gap, -2)
  d2 = applyTap(cur, d2, cur.view.k + '|lap', T0 + 245_000)
  cur = hyroxView({}, d2, p, who, true, actions)
  assert.equal(cur.view.btn[0].id, 'end'); assert.equal(cur.view.btn.length, 1)
  d2 = applyTap(cur, d2, cur.view.k + '|end', T0 + 390_000); assert.equal(d2.cp[0], 390_000)
  // Rox puis SkiErg : rappel « 1:50/500 » sur le relais de Pierre, consigne de Laurent dans « Ensuite »
  cur = hyroxView({}, d2, p, who, true, actions)
  d2 = applyTap(cur, d2, cur.view.k + '|rox:A', T0 + 420_000)
  cur = hyroxView({}, d2, p, who, true, actions)
  assert.match(cur.view.rel.amt, /1:50\/500/); assert.match(cur.view.next, /Laurent .*1:45\/500/)
  assert.equal(cur.view.btn[0].id, 'swap:B')
  // dernier relais du plan : le bouton principal termine l'atelier (plus de relais à l'infini avec le bouton Action)
  d2 = applyTap(cur, d2, cur.view.k + '|swap:B', T0 + 450_000)
  cur = hyroxView({}, d2, p, who, true, actions)
  assert.equal(cur.view.btn[0].id, 'exit'); assert.equal(cur.view.btn[0].label, 'Fin SkiErg')
  d2 = applyTap(cur, d2, cur.view.k + '|exit', T0 + 480_000); assert.equal(d2.cp[2], 480_000)
})

test('Strava : TCX avec un tour par segment, FC et description', async () => {
  const { buildTcx, stravaText, stravaLaps, stravaTag } = await import('../src/lib/strava.js')
  const d = emptyData(1); d.startedAt = T0
  SEGS.forEach((g, i) => { d.cp[i] = (i + 1) * 120_000 })
  const s = { name: 'Hyrox Paris', kind: 'course', data: d }
  const laps = stravaLaps(s)
  assert.equal(laps.length, SEGS.length); assert.equal(laps[0].label, 'Course 1'); assert.equal(laps[2].label, 'SkiErg')
  const hr = { t: Array.from({ length: 400 }, (_, k) => k * 10), bpm: Array.from({ length: 400 }, () => 160), offset_s: 0 }
  const x = buildTcx(s, hr)
  assert.match(x, /<Lap StartTime="/); assert.equal((x.match(/<Lap /g) || []).length, SEGS.length); assert.match(x, /<HeartRateBpm><Value>160<\/Value>/)
  const t = stravaText(s, plan, 'Laurent')
  assert.match(t.description, /en duo avec Laurent/); assert.match(t.description, /SkiErg 2:00/)
  assert.equal(stravaTag('course'), 'Race')
})
