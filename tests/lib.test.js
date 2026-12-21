import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { SEGS, N, defaultPlan, fmt, parseT } from '../src/lib/hyrox.js'
import { emptyData, actions, split, stStats, nextIdx } from '../src/lib/session.js'
import { summary, athleteStats, insights } from '../src/lib/analyze.js'
import { predictDuo, estimatePartner } from '../src/lib/predict.js'
import { buildProgram, phaseFor, wellNorm } from '../src/lib/program.js'
import { targets } from '../src/lib/nutrition.js'
import { cycleInfo, flag, MARKERS } from '../src/lib/health.js'
import { convert, athletesIn, detect } from '../src/lib/importers.js'
import { parseCSV } from '../src/lib/hr.js'

test('31 segments, formats', () => {
  assert.equal(N, 31); assert.equal(fmt(3725), '1:02:05'); assert.equal(parseT('5:30'), 330); assert.ok(Number.isNaN(parseT('a:1')))
})
test('pointage duo complet', () => {
  const plan = defaultPlan(); let d = actions.start(emptyData(1), 0), t = 0
  while (nextIdx(d) >= 0) {
    const g = SEGS[nextIdx(d)]; t += 20000
    if (g.type === 'rox' && g.dir === 'in') d = actions.roxStart(d, t, 'A', plan)
    else if (g.type === 'st') { d = actions.swapRelay(d, t, 'B', plan); t += 20000; d = actions.exitStation(d, t) }
    else d = actions.endSegment(d, t)
  }
  assert.equal(d.cp[N - 1], t)
  const i = SEGS.findIndex(g => g.id === 'ski'), x = stStats(d, i)
  assert.equal(x.work.A, 20); assert.equal(x.work.B, 20); assert.equal(x.trans, 0)
  const s = { id: 'x', team_id: 't', athletes: { A: 'u1', B: 'u2' }, session_date: '2026-11-10', data: d }
  const sum = summary(s, plan); assert.ok(sum.complete); assert.equal(sum.all.n, 31)
  const st = athleteStats('u1', [s], { t: plan }); assert.ok(st.pace > 0)
  assert.ok(Array.isArray(insights(sum)))
})
test('prédiction : moyenne harmonique et estimation', () => {
  const A = { st: { ski: 200 }, pace: 300, rox: 25 }, B = { st: { ski: 300 }, pace: 330, rox: 30 }
  const p = predictDuo(A, B, defaultPlan())
  assert.equal(Math.round(p.share.ski * 100), 60)
  assert.ok(p.seg.ski === 240 + 28); assert.equal(p.seg.r1, 330)
  const e = estimatePartner(B, { sex: 'M', birth_year: 1985, weight_kg: 80 }, { sex: 'F', birth_year: 1990, weight_kg: 60 })
  assert.ok(e.st.ski > 300 && e.estimated)
})
test('programme, nutrition, santé', () => {
  assert.equal(phaseFor(1).id, 'course'); assert.equal(phaseFor(30).id, 'fondation')
  // Forme 0–5 : une seule mauvaise journée n'adapte qu'aujourd'hui et demain (lundi = 0 → seuil du lundi remplacé)
  const E = (day, d) => ({ day, data: { ...d, v: 2 } })
  const base = buildProgram({ weeks: 10, perWeek: 4 })
  const p1 = buildProgram({ weeks: 10, perWeek: 4, well: [E('2026-11-16', { fatigue: 5, sleep: 3, soreness: 1 })], todayISO: '2026-11-16', today: 0 })
  assert.ok(!p1.light); assert.equal(p1.days[0].key, 'z2'); assert.equal(base.days[0].key, 'seuil'); assert.equal(p1.days[3].key, base.days[3].key)
  const p2 = buildProgram({ weeks: 10, perWeek: 4, well: [E('2026-11-16', { fatigue: 3, sleep: 3, soreness: 1 })], todayISO: '2026-11-16', today: 0 })
  assert.equal(p2.days[0].key, 'seuil'); assert.ok(p2.days[0].min < base.days[0].min)
  // Semaine allégée seulement sur la moyenne de 5 jours (≥ 3 saisies)
  const bad = ['2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16'].map(d => E(d, { fatigue: 4, sleep: 2, soreness: 3 }))
  const p = buildProgram({ weeks: 5, weak: ['wb'], well: bad, todayISO: '2026-11-16', today: 0, perWeek: 4 })
  assert.equal(p.days.length, 7); assert.ok(p.light); assert.ok(!p.days.some(d => d.key === 'seuil'))
  // Anciennes saisies 1–5 converties : fatigue 5 → 5, sommeil 1 → 0
  assert.deepEqual(wellNorm({ data: { fatigue: 5, sleep: 1, soreness: 3, mood: 3 } }), { fatigue: 5, sleep: 0, soreness: 2.5, mood: 2.5, v: 2 })
  const t = targets({ sex: 'M', weight_kg: 80, height_cm: 180, birth_year: 1986 }); assert.equal(t.prot, 144)
  const c = cycleInfo(['2026-09-01', '2026-09-29', '2026-10-27'], new Date('2026-11-05T12:00'))
  assert.equal(c.len, 28); assert.equal(c.day, 10)
  assert.equal(flag(MARKERS.find(m => m.id === 'crp'), 'M', 8), 'haut')
})
test('CSV FC', () => {
  const r = parseCSV('Date;FC (bpm)\n10/11/2026 18:00:00;120\n10/11/2026 18:00:05;125')
  assert.equal(r.length, 2); assert.equal(r[1][1], 125)
})
test('import sauvegarde Chrono Hyrox Duo', { skip: !fs.existsSync('/mnt/user-data/outputs/sauvegarde-hyrox-duo-2026-11-19.json') }, () => {
  const j = JSON.parse(fs.readFileSync('/mnt/user-data/outputs/sauvegarde-hyrox-duo-2026-11-19.json', 'utf8'))
  assert.equal(detect(j), 'chrono'); assert.deepEqual(athletesIn(j), ['L', 'P'])
  const r = convert(j, { P: 'A', L: 'B' })
  assert.equal(r.sessions.length, 2)
  const s = r.sessions.find(x => x.session_date === '2026-11-10')
  assert.ok(s.hr.A && s.hr.B); assert.equal(s.data.runs.r6.A, 0.3)
  assert.ok(Object.values(s.data.relays).flat().every(x => x.w === 'A' || x.w === 'B'))
  assert.ok(r.strat.burp.t.every(x => x.w === 'A' || x.w === 'B'))
})
test('sommeil', async () => {
  const { durationMin, sleepStats, sleepAdvice, nightsFrom } = await import('../src/lib/sleep.js')
  assert.equal(durationMin('23:30', '07:00'), 450)
  const E = [0, 1, 2, 3, 4].map(i => ({ day: `2026-11-${18 - i}`, data: { asleep: 360 + i * 10, bed: i % 2 ? '23:00' : '00:30', quality: 2 } }))
  const st = sleepStats(E, { today: new Date('2026-11-19T08:00') })
  assert.equal(st.n, 5); assert.ok(st.debt > 400); assert.ok(sleepAdvice(st).some(a => a.tone === 'bad'))
  const t = Date.parse('2026-11-18T23:00:00')
  const n = nightsFrom([{ a: t, b: t + 3 * 36e5, v: 'HKCategoryValueSleepAnalysisAsleepCore' }, { a: t + 36e5, b: t + 7 * 36e5, v: 'HKCategoryValueSleepAnalysisAsleepUnspecified' }])
  assert.equal(n.length, 1); assert.equal(n[0].data.asleep, 420)
})
test('alimentation : apports et recommandations', async () => {
  const { intakes, recommend, gaps } = await import('../src/lib/diet.js')
  const p = { sex: 'F', weight_kg: 62, height_cm: 168, birth_year: 1990 }
  const vegan = { type: 'vegetalien', q: { feculents: 3, legumes: 2, fruits: 2, legumineuses: 4, soja: 1, oleagineux: 1, mg_ajoutees: 2 }, s: {} }
  const I = intakes(vegan); assert.ok(I.p > 40 && I.p < 90); assert.equal(I.b12 < 1, true)
  const R = recommend(vegan, p)
  assert.ok(R.some(r => /B12/.test(r.text) && r.type === 'complément'))
  assert.ok(R.some(r => /algue/.test(r.why)))
  const junk = { type: 'omnivore', q: { feculents: 2, boissons_sucrees: 2, sucres: 3, charcuterie: 5 }, s: {} }
  const R2 = recommend(junk, { sex: 'M', weight_kg: 80 })
  assert.ok(R2.filter(r => r.type === 'remplacer').length >= 3)
  assert.equal(gaps(junk, { sex: 'M', weight_kg: 80 }).length, 11)
})
test('cycle : phases, adaptation, pondération', async () => {
  const { phaseOn, cycles, phaseEffects, adjustTime } = await import('../src/lib/health.js')
  const { adaptToCycle, buildProgram } = await import('../src/lib/program.js')
  const E = [{ day: '2026-10-01', data: { end: '2026-10-05' } }, { day: '2026-10-29', data: { end: '2026-11-02', symptoms: 'crampes' } }]
  assert.equal(cycles(E)[0].len, 28); assert.equal(cycles(E)[0].period, 5)
  assert.equal(phaseOn(E, '2026-10-03').phase, 'menstruelle')
  assert.equal(phaseOn(E, '2026-10-10').phase, 'folliculaire')
  assert.equal(phaseOn(E, '2026-10-14').phase, 'ovulatoire')
  assert.equal(phaseOn(E, '2026-10-20').phase, 'luteale')
  assert.equal(phaseOn(E, '2026-10-26').phase, 'premenstruelle')
  assert.equal(phaseOn(E, '2026-11-30').day, 5)   // projection sur le cycle suivant
  const p = buildProgram({ weeks: 6, perWeek: 4, cycleDays: Array(7).fill({ phase: 'premenstruelle', day: 25 }) })
  assert.ok(!p.days.some(d => ['seuil', 'compromis', 'simu'].includes(d.key)))
  const ef = phaseEffects([{ phase: 'menstruelle', rel: 0.06 }, { phase: 'menstruelle', rel: 0.05 }, { phase: 'folliculaire', rel: 0.0 }, { phase: 'folliculaire', rel: 0.01 }])
  assert.ok(ef.menstruelle.effect > ef.folliculaire.effect)
  assert.ok(adjustTime(5000, 'menstruelle', ef) < 5000)
})
test('séance spécialisée : réalisé, progression, équivalents Hyrox, charge', async () => {
  const C = await import('../src/lib/custom.js'), Ld = await import('../src/lib/load.js')
  const blocks = [{ ex: 'ski', sets: 2, rest: 60, w: 'A', target: { meters: 250, time: 55 } }, { ex: 'squat', sets: 1, rest: 0, w: 'A', target: { reps: 6, load: 80 } }, { ex: 'plank', sets: 1, rest: 0, w: 'A', target: { time: 60 } }]
  const d = C.emptyCustom(blocks); assert.equal(d.steps.length, 4)
  d.startedAt = 0
  d.steps[0].s = 0; d.steps[0].e = 50000; d.steps[0].done = { meters: 250 }
  d.steps[1].s = 110000; d.steps[1].e = 170000; d.steps[1].done = { meters: 250 }
  d.steps[2].s = 200000; d.steps[2].e = 230000; d.steps[2].done = { reps: 6, load: 80, rpe: 7 }
  d.steps[3].s = 240000; d.steps[3].e = 300000; d.steps[3].done = { time: 70 }
  const s = { id: 'x', session_date: '2026-11-19', athletes: { A: 'u', B: null }, data: d }
  assert.ok(C.achievement(d.steps[0]) > 1); assert.ok(C.achievement(d.steps[1]) < 1); assert.ok(C.achievement(d.steps[3]) > 1)
  const sum = C.customSummary(s); assert.equal(sum.done, 4); assert.equal(sum.total, 300)
  const pr = C.progression(s); const sq = pr.find(p => p.ex === 'squat')
  assert.equal(sq.next.load, 85); assert.ok(sq.e1rm > 90)
  const eq = C.stationEquivalents(s, 'u'); assert.equal(eq.length, 2); assert.equal(Math.round(eq[0].full), 200)
  const { athleteStats } = await import('../src/lib/analyze.js')
  const st = athleteStats('u', [s], {}); assert.ok(st.st.ski > 200 && st.st.ski < 240)
  assert.ok(C.kcalFromHR(150, 60, { sex: 'M', weight_kg: 80, birth_year: 1986 }) > 600)
  assert.equal(Ld.dayTypeFromKcal(800, 60), 'intense')
  const tl = Ld.trainingLoad([s], 'u', new Date('2026-11-20T10:00')); assert.ok(tl.acute > 0)
})
test('coach intégré (gratuit)', async () => {
  const { localCoach } = await import('../src/lib/coachLocal.js')
  const C = await import('../src/lib/custom.js'), { defaultPlan } = await import('../src/lib/hyrox.js'), S = await import('../src/lib/session.js')
  const plan = defaultPlan(); let d = S.actions.start(S.emptyData(1), 0), t = 0
  const { SEGS } = await import('../src/lib/hyrox.js')
  while (S.nextIdx(d) >= 0) { const g = SEGS[S.nextIdx(d)]; t += g.type === 'st' ? 300000 : 20000; if (g.type === 'rox' && g.dir === 'in') d = S.actions.roxStart(d, t, 'A', plan); else if (g.type === 'st') { d = S.actions.swapRelay(d, t, 'B', plan); t += 20000; d = S.actions.exitStation(d, t) } else d = S.actions.endSegment(d, t) }
  const txt = localCoach({ id: 'x', athletes: { A: 'a', B: 'b' }, data: d }, plan, w => w)
  assert.match(txt, /En bref/); assert.match(txt, /À travailler/); assert.match(txt, /Prochaine séance/); assert.match(txt, /relais/i)
  const cd = C.emptyCustom([{ ex: 'squat', sets: 1, rest: 0, w: 'A', target: { reps: 6, load: 80 } }]); cd.startedAt = 0; cd.steps[0].s = 0; cd.steps[0].e = 30000; cd.steps[0].done = { reps: 6, load: 80 }
  assert.match(localCoach({ athletes: { A: 'a' }, data: cd }, null, w => w), /Squat/)
})

test('atelier raccourci : quantité réelle et objectif ajusté', async () => {
  const { qtyOf, qtyFrac } = await import('../src/lib/session.js')
  const d = { qty: { ski: 800 } }
  assert.equal(qtyOf(d, 'ski'), 800); assert.equal(qtyFrac(d, 'ski'), 0.8)
  assert.equal(qtyOf(d, 'row'), 1000); assert.equal(qtyFrac({}, 'wb'), 1)
})

test('relais de séance perso : découpage rapide et temps au prorata', async () => {
  const { genRelays, timeRelays, relayUnit } = await import('../src/lib/custom.js')
  const L = genRelays('B', 30, 232, 's'); assert.equal(L.length, 8); assert.equal(L[0].w, 'B'); assert.equal(L[7].q, 22)
  const x = { ex: 'row', s: 1000, e: 241000, target: { meters: 1000 } }; assert.equal(relayUnit(x), 'm')
  const T = timeRelays(x, [{ w: 'B', q: 250, u: 'm' }, { w: 'A', q: 500, u: 'm' }, { w: 'B', q: 250, u: 'm' }])
  assert.equal(T[0].s, 1000); assert.equal(T[0].e, 61000); assert.equal(T[2].e, 241000); assert.ok(T[1].est)
})

test('ressenti par athlète : chacun le sien, sans écraser l’autre', async () => {
  const { rpeOf, withRpe } = await import('../src/lib/custom.js')
  const { sessionRPE } = await import('../src/lib/load.js')
  let d = withRpe({ meters: 1000 }, 'A', 8); d = withRpe(d, 'B', 6)
  assert.equal(rpeOf(d, 'A'), 8); assert.equal(rpeOf(d, 'B'), 6); assert.equal(d.rpe, 7); assert.equal(d.meters, 1000)
  assert.equal(rpeOf(withRpe({ rpe: 9 }, 'A', 9), 'B'), null)
  const s = { athletes: { A: 'p', B: 'm' }, data: { format: 'custom', steps: [{ ex: 'ski', done: d }] } }
  assert.equal(sessionRPE(s, 'p'), 8); assert.equal(sessionRPE(s, 'm'), 6)
})

test('ressenti vs effort estimé : coup de mou, tendance de fond, cycle', async () => {
  const { readEffort, estFromHR } = await import('../src/lib/effort.js')
  assert.ok(estFromHR(170, 190, 60) > 7.5); assert.ok(estFromHR(120, 190, 60) < 5)
  const P = (date, gap, kind = 'cardio') => ({ id: date, date, kind, felt: 6 + gap, est: 6, gap })
  const old = ['2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'].map(d => P(d, 0))
  // coup de mou : séances récentes normales, celle-ci +2
  const calm = [...old, P('2026-11-10', 0), P('2026-11-17', 0.2)]
  assert.equal(readEffort(P('2026-11-24', 2), { history: calm }).level, 'dip')
  // tendance : les 3 dernières semaines déjà plus dures
  const tired = [...old, P('2026-11-10', 1.5), P('2026-11-17', 1.5)]
  assert.equal(readEffort(P('2026-11-24', 2), { history: tired }).level, 'trend')
  assert.equal(readEffort(P('2026-11-24', -2), { history: calm }).level, 'easy')
  // cycle : la phase est citée
  const cyc = [{ day: '2026-11-22', data: { start: true } }]
  const R = readEffort(P('2026-11-24', 2), { history: calm, cycle: cyc })
  assert.ok(!R.why.length || /cycle/.test(R.why[0]))
})

test('part de chacun sur un exercice en relais', async () => {
  const { shareOf } = await import('../src/lib/custom.js')
  const x = { relays: [{ w: 'B', q: 250, u: 'm', s: 0, e: 60000 }, { w: 'A', q: 500, u: 'm', s: 60000, e: 180000 }, { w: 'B', q: 250, u: 'm', s: 180000, e: 240000 }] }
  assert.equal(shareOf(x, 'A').pct, 0.5); assert.equal(shareOf(x, 'A').amt, 500); assert.equal(shareOf(x, 'B').n, 2)
  const y = { relays: [{ w: 'A', s: 0, e: 30000 }, { w: 'B', s: 30000, e: 90000 }] }
  assert.equal(Math.round(shareOf(y, 'B').pct * 100), 67); assert.equal(shareOf(y, 'B').u, 's')
})

test('fiches atelier : diagnostic, séance ciblée et charges', async () => {
  const { DRILLS, DRILL_ORDER, diagnose, drillCtx, drillSession, drillResults } = await import('../src/lib/drills.js')
  const { expand, EX } = await import('../src/lib/custom.js')
  assert.equal(DRILL_ORDER.length, 9)
  for (const st of DRILL_ORDER) {
    const ctx = drillCtx(st, { profile: { sex: 'F' }, e1rm: { squat: 70 }, pace: 300 })
    for (const f of DRILLS[st].factors) {
      const S = drillSession(st, [f.id], ctx), steps = expand(S.blocks)
      assert.ok(steps.length >= 2, st + '/' + f.id); steps.forEach(x => assert.ok(EX[x.ex], 'exercice inconnu ' + x.ex))
      steps.forEach(x => Object.values(x.target || {}).forEach(v => assert.ok(v == null || Number.isFinite(v), st + '/' + f.id + ' cible invalide')))
    }
    const T = DRILLS[st].test(ctx); assert.ok(expand(T.blocks).length === 1)
  }
  assert.equal(drillCtx('wb', { profile: { sex: 'M' } }).L, 6); assert.equal(drillCtx('push', { profile: { sex: 'F' } }).L, 102)
  const D = diagnose('wb', { self: { state: 'physique', urgency: 3 }, drop: 0.25 })
  assert.equal(D[0].id, 'endurance'); assert.ok(D[0].why.length >= 2)
  assert.equal(diagnose('pull', { self: { state: 'charge', urgency: 2, cur: 100, target: 150 } })[0].id, 'force')
  const s = { athletes: { A: 'u', B: null }, session_date: '2026-11-20', data: { format: 'custom', startedAt: 1, drillTest: 'wb', steps: [{ ex: 'wb', w: 'A', s: 0, e: 300000, done: { reps: 100 } }] } }
  assert.equal(drillResults([s], 'u', 'wb')[0].t, 300)
})

test('plan de relais : ergos durée × allure, reste à répartir, conversion des anciennes tranches', async () => {
  const R = await import('../src/lib/relayplan.js')
  assert.equal(R.distOf(30, 122), 123)   // 30 s à 2:02/500 m ≈ 123 m
  const old = { u: 's', tot: 240, trans: 4, t: [{ a: 0, b: 30, w: 'A' }, { a: 30, b: 60, w: 'B' }] }
  const rows = R.rowsOf(old, 'ski', { A: 110, B: 122 })
  assert.equal(rows[0].q, 136); assert.equal(rows[1].q, 123); assert.equal(rows[0].dur, 30)
  const st = R.stratOf(rows, 'ski', old); assert.equal(st.u, 'm'); assert.equal(st.tot, 1000); assert.equal(st.t[1].a, 136); assert.equal(st.t[1].pace, 122)
  assert.equal(R.doneQty(rows), 259); assert.equal(R.ergTime(rows, 4), 64)
  const w = R.stratOf([{ w: 'A', q: 60 }, { w: 'B', q: 40 }], 'wb'); assert.equal(w.t[1].b, 100); assert.equal(w.u.trim(), 'reps')
  const { planRelays, relayObjective, normPlan } = await import('../src/lib/hyrox.js')
  const P = normPlan({ strat: { ski: st } }); assert.equal(relayObjective(P, 'ski', 0, 'A'), 30)
})

test('relais ergo : mètres ↔ durée', async () => {
  const { ergUpdate, withDur } = await import('../src/lib/relayplan.js')
  const a = ergUpdate({ w: 'A', q: 0, dur: null, pace: null }, { q: 250 }, 130)
  assert.equal(a.dur, 65); assert.equal(a.pace, 130)
  const b = ergUpdate(a, { dur: 60 }); assert.equal(b.q, 231)
  const c = ergUpdate({ w: 'B', q: 250, dur: null, pace: null }, { pace: 125 }); assert.equal(c.dur, 63)
  assert.equal(withDur([{ w: 'A', q: 500 }], { A: 120 })[0].dur, 120)
})

test('bips de relais : mi-relais, 5 dernières secondes, changement', async () => {
  const { relayCues } = await import('../src/lib/beep.js')
  const all = T => { const out = []; for (let e = 0.2; e <= T + 0.5; e += 0.2) out.push(...relayCues(Math.round((e - 0.2) * 10) / 10, Math.round(e * 10) / 10, T)); return out }
  assert.deepEqual(all(30), ['mid', 'tick', 'tick', 'tick', 'tick', 'tick', 'change'])
  assert.deepEqual(all(8), ['tick', 'tick', 'tick', 'tick', 'tick', 'change'])
  assert.deepEqual(all(12).filter(x => x === 'mid'), [])
  assert.deepEqual(relayCues(0, 5, 0), [])
})

test('relais : changer une durée déplace seulement la frontière voisine', async () => {
  const { setRelayDur } = await import('../src/lib/session.js')
  const rs = [{ w: 'A', s: 0, e: 40000 }, { w: 'B', s: 40000, e: 100000 }, { w: 'A', s: 100000, e: 138000 }]
  const x = setRelayDur(rs, 0, 50); assert.deepEqual(x.map(r => [r.s, r.e]), [[0, 50000], [50000, 100000], [100000, 138000]])
  const y = setRelayDur(rs, 2, 30); assert.deepEqual(y.map(r => [r.s, r.e]), [[0, 40000], [40000, 108000], [108000, 138000]])
  assert.equal(setRelayDur(rs, 0, 120), null)
  assert.equal(rs[0].e, 40000)
})

test('niveau : le 1er relais compte, et les séances récentes pèsent plus', async () => {
  const { athleteStats } = await import('../src/lib/analyze.js')
  const { emptyData } = await import('../src/lib/session.js')
  const mk = (date, pushDur) => { const d = emptyData(1); d.cp = d.cp.map((_, i) => (i + 1) * 100000); d.relays.push = [{ w: 'A', s: 0, e: pushDur * 1000, a: 0, b: 25 }, { w: 'B', s: pushDur * 1000, e: pushDur * 2000, a: 25, b: 50 }]
    return { id: date, session_date: date, team_id: 't', athletes: { A: 'u', B: 'v' }, data: d, plan: null } }
  const one = athleteStats('u', [mk('2026-12-01', 40)], {})
  assert.equal(Math.round(one.st.push), 80)   // 25 m en 40 s → 50 m en 80 s (avant : relais n°0 ignoré)
  const two = athleteStats('u', [mk('2026-12-01', 40), mk('2026-09-01', 60)], {})
  assert.ok(two.st.push < 90, 'la séance de septembre pèse peu : ' + two.st.push)
})

test('montre : écran Hyrox et taps appliqués avec l’heure du tap', async () => {
  const { hyroxView, applyTap, customView } = await import('../src/lib/live.js')
  const { normPlan } = await import('../src/lib/hyrox.js')
  const plan = normPlan(defaultPlan()), who = w => (w === 'A' ? 'Pierre' : 'Laurent')
  let d = emptyData(1)
  let cur = hyroxView({}, d, plan, who, true, actions)
  assert.equal(cur.view.k, 'start')
  d = applyTap(cur, d, 'start|start', 1_700_000_000_000)
  assert.equal(d.startedAt, 1_700_000_000_000)
  cur = hyroxView({}, d, plan, who, true, actions)
  assert.equal(cur.view.btn[0].id, 'end')
  // tap obsolète (autre écran) : ignoré
  assert.equal(applyTap(cur, d, 'xx|end', d.startedAt + 1000), null)
  d = applyTap(cur, d, cur.view.k + '|end', d.startedAt + 240_000)
  assert.equal(d.cp[0], 240_000)
  cur = hyroxView({}, d, plan, who, true, actions)      // Rox vers le SkiErg : départ de l'un des deux
  // plan de passage : fin du Rox prévue à obj r1 + ri1 ; écart = pointage réel (240 s) − prévu (obj r1)
  assert.equal(cur.view.pass, plan.obj.r1 + plan.obj.ri1)
  assert.equal(cur.view.gap, 240 - plan.obj.r1)
  const b = cur.view.btn.find(x => x.id.startsWith('rox:'))
  d = applyTap(cur, d, cur.view.k + '|' + b.id, d.startedAt + 260_000)
  cur = hyroxView({}, d, plan, who, true, actions)
  assert.ok(cur.view.rel && cur.view.rel.s === d.startedAt + 260_000)
  assert.ok(cur.view.btn.some(x => x.id.startsWith('swap:')))
  // séance spécifique
  const s = { athletes: { A: 'a', B: null }, data: { format: 'custom', startedAt: 1_700_000_000_000, steps: [{ ex: 'ski', w: 'A', target: { meters: 500 }, s: null, e: null }] } }
  const cv = customView(s, who, { stepLabel: () => 'SkiErg', exLabel: () => 'SkiErg', relaysOf: () => [], team: null })
  assert.equal(cv.view.btn[0].id, 'go')
  const nd = applyTap(cv, s.data, cv.view.k + '|go', s.data.startedAt + 5000)
  assert.equal(nd.steps[0].s, 5000)
})

test('D+ : km-effort, allure équivalente et dépense', async () => {
  const { kmEffort, paceOf, kcalFromMET } = await import('../src/lib/custom.js')
  assert.equal(kmEffort('run', 10, 300), 13)
  assert.equal(kmEffort('bike', 40, 1000), 50)
  const st = { ex: 'run', done: { time: 3600, meters: 10000, dplus: 200 } }
  const p = paceOf(st); assert.equal(p.v, 360); assert.equal(Math.round(p.flat), 300)
  assert.ok(kcalFromMET([st], { weight_kg: 60 }) > kcalFromMET([{ ex: 'run', done: { time: 3600, meters: 10000 } }], { weight_kg: 60 }))
})

test('séance hors statistiques et course avec D+ dans les estimations', async () => {
  const { athleteStats } = await import('../src/lib/analyze.js')
  const run = (id, sec, dplus, noStats) => ({ id, session_date: '2026-12-01', athletes: { A: 'u', B: null }, data: { format: 'custom', quick: true, startedAt: 0, ...(noStats ? { noStats: true } : {}), steps: [{ ex: 'run', w: 'A', target: {}, s: 0, e: sec * 1000, done: { time: sec, meters: 10000, ...(dplus ? { dplus } : {}) } }] } })
  const a = athleteStats('u', [run('a', 3000)], {}).pace
  assert.equal(Math.round(athleteStats('u', [run('a', 3000), run('b', 4200, 0, true)], {}).pace), Math.round(a))
  // 10 km en 1 h avec 200 m de D+ : allure équivalente plat 5:00/km, pas 6:00
  assert.equal(Math.round(athleteStats('u', [run('c', 3600, 200)], {}).pace), 300)
})

test('plan de relais : allure notée et relais consécutifs fusionnés', async () => {
  const { rowsOf, notePace } = await import('../src/lib/relayplan.js')
  assert.equal(notePace('1:50/500'), 110)
  const ski = { u: 's', tot: 240, t: [{ a: 0, b: 30, w: 'A', n: '1:50/500' }, { a: 30, b: 60, w: 'B', n: '1:45/500' }] }
  const R = rowsOf(ski, 'ski', { A: 140, B: 140 }); assert.equal(R[0].dur, 30); assert.equal(R[0].pace, 110); assert.equal(R[1].q, 143)
  const row = { u: 'm', tot: 1000, t: [{ a: 0, b: 250, w: 'B', n: 'x' }, { a: 250, b: 500, w: 'A', n: 'y' }, { a: 500, b: 750, w: 'A', n: 'y' }, { a: 750, b: 1000, w: 'B', n: 'z' }] }
  assert.deepEqual(rowsOf(row, 'row').map(r => r.w + r.q), ['B250', 'A500', 'B250'])
})

test('montre : tap envoyé sur un écran dépassé (hors ligne) appliqué si postérieur', async () => {
  const { hyroxView, applyTap } = await import('../src/lib/live.js')
  const { normPlan } = await import('../src/lib/hyrox.js')
  const plan = normPlan(defaultPlan()), who = w => w
  let d = actions.start(emptyData(1), 1_700_000_000_000)
  const v0 = hyroxView({}, d, plan, who, true, actions)
  d = applyTap(v0, d, v0.view.k + '|end', d.startedAt + 240_000)          // fin course 1
  const v1 = hyroxView({}, d, plan, who, true, actions)
  assert.equal(applyTap(v1, d, v0.view.k + '|end', d.startedAt + 240_800), null)   // double tap accidentel : ignoré
  const rox = v1.view.btn.find(b => b.id.startsWith('rox:')).id
  assert.ok(applyTap(v1, d, v0.view.k + '|' + rox, d.startedAt + 262_000))         // tap fait hors ligne sur l'ancien écran : appliqué
})

test('montre sans pointeur : le serveur applique les taps avec la logique du chrono', async () => {
  const { buildLive, applyTaps } = await import('../src/lib/serverlive.js')
  const s = { id: 'x', athletes: { A: 'a', B: 'b' }, names: {}, plan: null, data: emptyData(1) }, who = w => w
  assert.equal(buildLive(s, defaultPlan(), who).view.k, 'start')
  const t0 = 1_800_000_000_000
  const d = applyTaps(s, defaultPlan(), who, [{ action: 'start|start', at_ms: t0 }, { action: 'start|end', at_ms: t0 + 240_000 }])
  assert.equal(d.startedAt, t0); assert.equal(d.cp[0], 240_000)
  assert.equal(applyTaps(s, defaultPlan(), who, [{ action: 'zz|inconnu', at_ms: t0 }]), null)
})

test('duo : fusion des pointages des deux montres (< 10 % gardé, sinon écart à confirmer)', async () => {
  const { hyroxView, applyTap, resolveConflict, openConflicts } = await import('../src/lib/live.js')
  const { normPlan } = await import('../src/lib/hyrox.js')
  const plan = normPlan(defaultPlan()), who = w => (w === 'A' ? 'Pierre' : 'Marine')
  const T0 = 1_700_000_000_000
  let d = emptyData(1)
  d = applyTap(hyroxView({}, d, plan, who, true, actions), d, 'start|start', T0, 'p')
  let cur = hyroxView({}, d, plan, who, true, actions)
  const k1 = cur.view.k
  d = applyTap(cur, d, k1 + '|end', T0 + 240_000, 'p')           // Pierre pointe la fin de la course 1
  assert.equal(d.cp[0], 240_000)
  cur = hyroxView({}, d, plan, who, true, actions)
  // Marine pointe la même étape 5 s plus tard (< 10 % de 240 s) : ignoré
  assert.equal(applyTap(cur, d, k1 + '|end', T0 + 245_000, 'm'), null)
  // 40 s plus tard (> 10 %) : appliqué une seule fois, écart noté
  const d2 = applyTap(cur, d, k1 + '|end', T0 + 280_000, 'm')
  assert.ok(d2 && d2.cp[1] == null, 'pas de deuxième fin de segment')
  assert.equal(openConflicts(d2).length, 1)
  const r = resolveConflict(d2, 0, 'b')                              // on garde le temps de Marine
  assert.equal(r.cp[0], 280_000)
  assert.equal(openConflicts(r).length, 0)
  // montre hors ligne : « next » = bouton principal de l'écran actuel
  const d3 = applyTap(cur, d, 'vieux|next', T0 + 300_000, 'p')
  assert.ok(d3 && d3.cp[1] != null || (d3 && Object.values(d3.relays).some(x => x.length)))
  // projection du temps final : plan total + écart
  assert.ok(cur.view.tot > 0 && cur.view.proj === cur.view.tot + cur.view.gap)
})
