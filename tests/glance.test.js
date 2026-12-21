import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glanceOf } from '../src/lib/glance.js'

test('widgets : prochaine course et séances à venir', () => {
    const tp = { week: { days: [{ date: '2026-12-20', key: 'seuil', title: 'Seuil', min: 50 }, { date: '2026-12-21', key: 'repos', title: 'Repos' }, { date: '2026-12-22', key: 'ef', title: 'Footing', min: 40 }] },
      weekNext: { days: [{ date: '2026-12-28', key: 'simu', title: 'Simulation', min: 70 }] }, doneOn: d => d === '2026-12-22' }
    const g = glanceOf({ today: '2026-12-21', race: { name: 'Hyrox Toulouse', race_date: '2027-02-03' }, raceType: 'Hyrox Doubles', goal: '1:15:00', tp, planned: [] })
    assert.deepEqual(g.race, { name: 'Hyrox Toulouse', date: '2027-02-03', type: 'Hyrox Doubles', goal: '1:15:00' })
    assert.deepEqual(g.days.map(d => d.date), ['2026-12-21', '2026-12-22', '2026-12-28'])   // le 20 est dans la semaine précédente
    assert.equal(g.days[0].rest, true); assert.equal(g.days[0].detail, '')
    assert.equal(g.days[1].title, 'Footing'); assert.equal(g.days[1].detail, '40 min'); assert.equal(g.days[1].done, true)
    const g3 = glanceOf({ today: '2026-12-23', race: null, tp, planned: [], rhr: { v: 51.6, avg: 53 }, forme: 'Bonne' })
    assert.equal(g3.days[0].date, '2026-12-21'); assert.equal(g3.rhr, 52); assert.equal(g3.rhrAvg, 53); assert.equal(g3.forme, 'Bonne')
    const g2 = glanceOf({ today: '2026-12-21', race: null, tp: null, planned: ['Séance du coach'] })
    assert.equal(g2.race, null); assert.equal(g2.days[0].title, 'Séance du coach')
})
test('widgets : HXGlance.swift identique pour l’iPhone et la montre', () => {
    const a = readFileSync('ios/App/HyroxWidget/HXGlance.swift', 'utf8')
    assert.equal(readFileSync('ios/App/HyroxWatch Watch App/HXGlance.swift', 'utf8'), a)
    assert.equal(readFileSync('ios/watch/HXGlance.swift', 'utf8'), a)
})
