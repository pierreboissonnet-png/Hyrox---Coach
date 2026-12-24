import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlan, replan, progress, mondayOf, addDays, blocksFor } from '../src/lib/plan.js'
import { gapsOf, duoAdjust } from '../src/lib/gaps.js'
import { expand, newGroup, newBlock, achievement, stepLabel, isPlanned, fmtTarget } from '../src/lib/custom.js'
import { adaptBlocks, redFlags } from '../src/lib/pain.js'
import { playSteps, ROUTINE, suggestRoutine } from '../src/lib/stretch.js'
import { LIBRARY } from '../src/lib/library.js'
import { quickSession } from '../src/lib/activity.js'

const P = { sex: 'M', birth_year: 1990, weight_kg: 80 }
test('lacunes : atelier lent, course, force', () => {
  const stats = { st: { ski: 270, push: 200, pull: 270, burp: 300, row: 280, farm: 120, lunge: 270, wb: 480 }, pace: 420, sessions: 3 }
  const g = gapsOf(stats, { profile: P, e1rm: { squat: 70 } })
  assert.equal(g[0].id, 'wb'); assert.ok(g.some(x => x.kind === 'run')); assert.ok(g.some(x => x.kind === 'force'))
  const none = gapsOf({ st: {}, pace: null }, { profile: P }); assert.equal(none[none.length - 1].kind, 'test')
  const d = duoAdjust(g, [{ kind: 'station', st: 'push', label: 'Sled Push', why: 'lent' }, { kind: 'station', st: 'wb', label: 'Wall Balls', why: 'lent' }], { push: 0.62 }, { partner: 'Marine' })
  assert.deepEqual(d.both, ['wb']); assert.deepEqual(d.carry, ['push']); assert.ok(d.notes[0].includes('62 %'))
})
test('plan jusqu’à la course : phases, allègement, ciblage, retard', () => {
  const from = '2026-11-18', race = { id: 'r', name: 'Paris', race_date: '2027-03-14', format: 'duo' }
  const gaps = [{ kind: 'station', st: 'wb', label: 'Wall Balls', score: 0.3 }, { kind: 'run', id: 'run', label: 'Course', score: 0.2 }]
  const p = createPlan({ race, from, perWeek: 4, gaps, duo: { focus: ['push'], both: [], carry: ['push'], partner: 'Marine' }, pace: 320 })
  assert.equal(p.weeks[0].start, mondayOf(from)); assert.equal(p.weeks[p.weeks.length - 1].start, mondayOf(race.race_date))
  assert.equal(p.weeks[p.weeks.length - 1].phase.id, 'course'); assert.ok(p.weeks.some(w => w.deload))
  assert.ok(p.weeks.some(w => w.days.some(d => d.key === 'allure')), 'course faible → séance allure')
  assert.ok(p.weeks[0].focus.includes('wb')); assert.ok(p.weeks.some(w => w.days.some(d => d.duo && d.focus.includes('push'))))
  assert.ok(p.weeks.every(w => w.days.filter(d => d.key !== 'repos').length <= 4))
  // suivi : rien fait pendant 2 semaines → retard
  const later = addDays(from, 15), pr = progress(p, () => false, later)
  assert.equal(pr.status, 'behind')
  const q = replan(p, { race, from: later, perWeek: 4, gaps, level: -1 }, 'retard')
  assert.equal(q.weeks[0].start, p.weeks[0].start, 'historique conservé'); assert.equal(q.level, -1)
  const wk = q.weeks.find(w => w.start === mondayOf(later)), wk0 = p.weeks.find(w => w.start === mondayOf(later))
  assert.ok(wk.factor <= wk0.factor)
  const pr2 = progress(p, () => true, later, { ach: 1.1 }); assert.equal(pr2.status, 'ahead')
  assert.equal(progress(p, () => true, later, { raceChanged: true }).status, 'race')
  assert.equal(blocksFor('simu', {}), null); assert.ok(blocksFor('force', { e1rm: { squat: 100 }, phase: 'developpement' })[0].target.load === 80)
})
test('création : séries variables, EMOM, Tabata, AMRAP', () => {
  const st = expand([{ ...newBlock('bench'), sets: 2, setTargets: [{ reps: 10, load: 50 }, { reps: 6, load: 60 }] }, newGroup('emom'), newGroup('tabata'), newGroup('amrap'), newGroup('circuit')])
  assert.deepEqual(st.slice(0, 2).map(x => x.target.load), [50, 60])
  const em = st.filter(x => x.grp && x.grp.fmt === 'emom'); assert.equal(em.length, 10); assert.equal(em[1].window, 60); assert.ok(em[1].autoStart && !em[0].autoStart)
  const tb = st.filter(x => x.grp && x.grp.fmt === 'tabata'); assert.equal(tb.length, 8); assert.equal(tb[0].target.time, 20); assert.ok(tb[0].auto)
  const am = st.find(x => x.ex === 'amrap'); assert.equal(am.target.time, 720)
  assert.equal(achievement({ ...am, s: 0, e: 720000, done: { rounds: 6 } }), 6 / 5)
  assert.equal(achievement({ ...tb[0], s: 0, e: 20000, done: { reps: 8 } }), 1)
  assert.equal(st.filter(x => x.grp && x.grp.fmt === 'circuit').length, 12); assert.ok(stepLabel(em[2]).includes('min 3/10'))
  assert.ok(fmtTarget({ cal: 12, rir: 2 }).includes('12 cal'))
  LIBRARY.forEach(t => assert.ok(expand(t.blocks).length > 0, t.id))
})
test('activité hors plan et séance prévue', () => {
  const q = quickSession({ uid: 'u', ex: 'run', date: '2026-11-18', minutes: 40, km: 8, rpe: 6 })
  assert.equal(q.data.steps[0].e, 2400000); assert.equal(q.data.steps[0].done.meters, 8000); assert.ok(!isPlanned(q))
  assert.ok(isPlanned({ data: { format: 'custom', startedAt: null, steps: expand([newBlock('squat')]) } }))
})
test('douleurs et étirements', () => {
  const a = adaptBlocks([newBlock('squat'), newBlock('run'), newGroup('circuit')], ['genou'])
  assert.equal(a.blocks[0].ex, 'hipthrust'); assert.equal(a.blocks[1].ex, 'elliptical'); assert.ok(a.swaps.length >= 3)
  assert.equal(redFlags({ data: { level: 8, when: ['nuit'] } }).length, 2)
  assert.equal(playSteps(ROUTINE['apres-course'].items).length, 12)
  assert.equal(suggestRoutine({ data: { format: 'custom', blocks: [newBlock('bench')] } }).id, 'haut-corps')
})
test('bilan de niveau : complète les séances', async () => {
  const { withLevel } = await import('../src/lib/gaps.js')
  const W = withLevel({ st: { ski: 250 }, pace: null }, { squat: 90 }, { data: { st: { ski: 999, wb: 420 }, run: { k5: 1500 }, rm: { squat: { load: 80, reps: 5 }, deadlift: { load: 100, reps: 3 } } } })
  assert.equal(W.stats.st.ski, 250); assert.equal(W.stats.st.wb, 420); assert.equal(Math.round(W.stats.pace), 330)
  assert.equal(W.e1rm.squat, 93.33333333333333 > 90 ? 80 * (1 + 5 / 30) : 90); assert.equal(Math.round(W.e1rm.deadlift), 110)
})
test('semaine type, suggestions de course, lacunes comparées', async () => {
  const m = await import('../src/lib/plan.js')
  const T = [{ type: 'coach', act: 'spinning', intensity: 'modere', min: 45 }, { type: 'free' }, { type: 'renfo' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'rest' }]
  const p = m.createPlan({ race: { id: 'r', name: 'X', race_date: '2027-03-14', format: 'solo' }, from: '2026-11-20', perWeek: 4, gaps: [{ kind: 'test', label: 'Données insuffisantes' }], template: T })
  assert.deepEqual(p.gapsAt, [])
  p.weeks.slice(0, -1).forEach(w => { assert.equal(w.days[0].key, 'coach'); assert.equal(w.days[6].key, 'repos'); assert.ok(w.days.filter(d => d.key !== 'repos').length <= 4) })
  assert.ok(p.weeks[2].days[2].title.includes('renfo sans coach'))
  const R = m.runSuggestions({ week: p.weeks[0], doneOn: () => false, today: p.weeks[0].days[5].date, gaps: [] })
  assert.equal(R.list[0].title, 'Footing de reprise')
  const q = m.addToWeek(p, p.weeks[0].start, R.days[0].date, R.list[0]); assert.ok(q.weeks[0].days.find(d => d.date === R.days[0].date).added)
})
test('ressenti : lacunes et charges progressives', async () => {
  const { withSelf } = await import('../src/lib/gaps.js'), m = await import('../src/lib/plan.js')
  const g = withSelf([{ id: 'wb', kind: 'station', st: 'wb', label: 'Wall Balls', score: 0.3, why: 'lent' }, { id: 'test', kind: 'test', label: 'x', score: 0 }],
    { wb: { state: 'maitrise' }, push: { state: 'charge', urgency: 3, cur: 102, target: 152 }, run: { state: 'compromis', urgency: 2 }, ski: { state: 'technique', urgency: 1 } })
  assert.equal(g[0].id, 'push'); assert.ok(g[0].why.includes('102 → 152')); assert.equal(g.find(x => x.id === 'wb').score, 0.15); assert.equal(g[g.length - 1].kind, 'test')
  const p = m.createPlan({ race: { id: 'r', name: 'X', race_date: '2027-03-14', format: 'solo' }, from: '2026-11-20', perWeek: 4, gaps: g })
  const loads = p.weeks.flatMap(w => w.days).filter(d => d.blocks).flatMap(d => d.blocks).filter(b => b.ex === 'push' && b.target && b.target.load).map(b => b.target.load)
  assert.ok(loads.length >= 2); assert.ok(loads[0] < loads[loads.length - 1]); assert.ok(Math.max(...loads) <= 152)
  assert.ok(p.weeks.flatMap(w => w.days).some(d => d.key === 'compromis'))
})
test('semaine type : deux séances le même jour', async () => {
  const m = await import('../src/lib/plan.js')
  const T = [{ type: 'coach', act: 'spinning', intensity: 'modere', min: 45, second: { type: 'renfo' } }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'rest' }]
  const p = m.createPlan({ race: { id: 'r', name: 'X', race_date: '2027-03-14', format: 'solo' }, from: '2026-11-20', perWeek: 5, gaps: [], template: T })
  const w = p.weeks[2], mon = w.days.filter(d => d.date === w.start)
  assert.equal(mon.length, 2); assert.equal(mon[0].key, 'coach'); assert.ok(mon[1].title.includes('renfo sans coach')); assert.equal(mon[1].slot, 2)
  assert.equal(w.days.filter(d => d.key !== 'repos').length, 5)
  const q = m.addToWeek(p, w.start, w.start, { key: 'z2', title: 'X', detail: '', zone: 'Z2', min: 30, blocks: [] }); assert.equal(q.weeks[2].days.filter(d => d.title === 'X').length, 1)
})
test('cours avec coach : ne pas y aller puis le remettre', async () => {
  const m = await import('../src/lib/plan.js')
  const T = [{ type: 'coach', act: 'spinning', intensity: 'modere', min: 45 }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'rest' }]
  const p = m.createPlan({ race: { id: 'r', name: 'X', race_date: '2027-03-14', format: 'solo' }, from: '2026-11-20', perWeek: 4, gaps: [], template: T })
  const mon = p.weeks[2].start, d0 = p.weeks[2].days[0]
  assert.equal(d0.key, 'coach'); assert.ok(d0.detail.includes('Rien d’autre'))
  const q = m.skipCoach(p, mon, 1, { pace: 320 }), d1 = q.weeks[2].days[0]
  assert.notEqual(d1.key, 'coach'); assert.equal(d1.key, d0.replaces || 'z2'); assert.ok(d1.blocks); assert.ok(d1.coachSkipped)
  const r = m.restoreCoach(q, mon, 1); assert.equal(r.weeks[2].days[0].key, 'coach'); assert.ok(!r.weeks[2].days[0].coachSkipped)
})

test('progression bienveillante : pas de « retard » les 2 premières semaines, activités en plus comptées', async () => {
  const { progress, addDays } = await import('../src/lib/plan.js')
  const today = '2026-11-23', mk = created => ({ created, weeks: [{ start: '2026-11-02', days: Array.from({ length: 21 }, (_, i) => ({ date: addDays('2026-11-02', i), key: i % 7 === 6 ? 'repos' : 'z2' })) }] })
  const none = () => false
  assert.equal(progress(mk('2026-11-16'), none, today).status, 'ok')                       // plan récent : aucune alerte
  assert.equal(progress(mk('2026-11-02'), none, today).status, 'behind')                   // 2 semaines sans rien : on propose d'ajuster
  const half = d => d.endsWith('3') || d.endsWith('5') || d.endsWith('7') || d.endsWith('9') || d.endsWith('1')
  assert.equal(progress(mk('2026-11-02'), half, today, { extras: 3 }).status, 'ok')        // activités en plus : compensent
})

test('renfo sans coach : la durée choisie dans la semaine type est respectée', async () => {
  const m = await import('../src/lib/plan.js')
  const T = [{ type: 'renfo', min: '35' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free' }, { type: 'free', second: { type: 'renfo', min: 70 } }, { type: 'rest' }]
  const p = m.createPlan({ race: { id: 'r', name: 'X', race_date: '2027-03-14', format: 'solo' }, from: '2026-11-20', perWeek: 4, gaps: [], template: T })
  const w = p.weeks[2], mon = w.days.find(d => d.day === w.days[0].day && (d.slot || 1) === 1)
  assert.ok(mon.title.includes('renfo sans coach')); assert.equal(mon.min, 35)
  const sat2 = w.days.find(d => d.slot === 2); assert.ok(sat2); assert.equal(sat2.min, 70)
})

test('formats v2 : Spartan Hurricane Heat 12 h et course à pied', async () => {
  const { generateWeeks, planKind } = await import('../src/lib/plan.js')
  const { formatInfo } = await import('../src/lib/formats.js')
  const hh = { race_date: '2027-09-18', sport: 'ocr', variant: 'hh12', format: 'solo' }
  assert.equal(planKind(hh), 'hh')
  assert.equal(formatInfo(hh).title, 'Spartan Hurricane Heat 12 h')
  const W = generateWeeks({ race: hh, from: '2027-05-03', perWeek: 5 })
  const keys = W.flatMap(w => w.days.map(d => d.key))
  assert.ok(keys.includes('ruck') && keys.includes('portes'), keys.join(','))
  const ruck = W.flatMap(w => w.days).filter(d => d.key === 'ruck')
  assert.ok(ruck[ruck.length - 1].min >= ruck[0].min, 'la marche lestée s’allonge')
  assert.ok(ruck.every(d => d.blocks && d.blocks.length))
  const run = generateWeeks({ race: { race_date: '2027-04-10', sport: 'run', variant: 'semi' }, from: '2027-02-01', perWeek: 4 })
  assert.ok(run.flatMap(w => w.days).some(d => d.key === 'vma'))
  assert.equal(planKind({ sport: 'hyrox' }), 'hyrox')
})

test('générateur de séance : groupe de 3 sans sled', async () => {
  const { generateSession } = await import('../src/lib/generator.js')
  const { EX } = await import('../src/lib/custom.js')
  const g = generateSession({ people: [{ name: 'Pierre', level: 'conf' }, { name: 'Marine', level: 'moy', sex: 'F', weak: ['wb'] }, { name: 'Invité' }], minutes: 45, goal: 'simu', equip: ['ski', 'row', 'wb', 'kb'], force: 'rotation' })
  assert.match(g.title, /Rotation à 3 postes/)
  assert.equal(g.targets[1].wb.reps, 25)   // point faible : 5 de plus
  const exs = g.blocks.flatMap(b => b.type === 'group' ? b.items : [b]).map(b => b.ex)
  assert.ok(exs.every(x => EX[x]), 'exercices connus : ' + exs.join(','))
  for (const goal of ['force', 'cardio', 'faibles']) { const x = generateSession({ people: [{ name: 'A' }], minutes: 30, goal, equip: [] }); assert.ok(x.blocks.length >= 3)
    assert.ok(x.blocks.flatMap(b => b.type === 'group' ? b.items : [b]).every(b => EX[b.ex]), goal) }
  // Tous les formats du catalogue : exercices connus, pas de valeur manquante, variété réelle
  const { FORMATS_GEN } = await import('../src/lib/generator.js'), seen = new Set()
  for (const f of Object.keys(FORMATS_GEN)) for (const eq of [[], ['ski', 'row', 'wb', 'kb', 'sled', 'sandbag', 'bike']]) {
    const x = generateSession({ people: [{ name: 'A' }, { name: 'B', sex: 'F' }, { name: 'C', level: 'deb' }], minutes: 45, goal: 'simu', equip: eq, force: f })
    assert.equal(x.id, f)
    assert.ok(x.blocks.flatMap(b => b.type === 'group' ? b.items : [b]).every(b => EX[b.ex]), f + ' : exercice inconnu')
    assert.ok(!x.steps.some(t => /undefined|NaN/.test(t)), f + ' : ' + x.steps.join(' | '))
  }
  for (let s = 0; s < 12; s++) seen.add(generateSession({ people: [{ name: 'A' }, { name: 'B' }], minutes: 45, goal: 'simu', equip: ['ski', 'wb'], seed: s }).id)
  assert.ok(seen.size >= 4, 'formats variés : ' + [...seen].join(','))
  // Jambes fatiguées : aucun mouvement de jambes ; « pas de burpees » respecté
  const j = generateSession({ people: [{ name: 'A' }], minutes: 40, goal: 'simu', equip: ['ski', 'wb', 'kb'], mood: ['jambes'], text: 'pas de burpees', seed: 4, force: 'emom' })
  assert.ok(!j.blocks.flatMap(b => b.type === 'group' ? b.items : [b]).some(b => ['wb', 'goblet', 'lunges', 'burpee', 'airsquat', 'jumplunge'].includes(b.ex)))
})
