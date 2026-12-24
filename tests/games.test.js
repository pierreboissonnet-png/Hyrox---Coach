import test from 'node:test'
import assert from 'node:assert/strict'
import { newDeck, rngOf, cardValue, cardTask, movesFromText, diceTask, spinWheel, wheelAngle, tally, turnOf, unitOf } from '../src/lib/games.js'
import { generateSession } from '../src/lib/generator.js'

test('paquet : 54 cartes uniques, mélange reproductible', () => {
  const d = newDeck(2, rngOf(1)); assert.equal(d.length, 54)
  assert.equal(new Set(d.map(c => c.joker ? 'J' + c.k : c.s + c.v)).size, 54)
  assert.deepEqual(newDeck(2, rngOf(1)), d); assert.notDeepEqual(newDeck(2, rngOf(2)), d)
})
test('valeurs et consignes des cartes', () => {
  assert.equal(cardValue({ s: 0, v: 'A' }), 11); assert.equal(cardValue({ s: 0, v: 'Q' }), 10); assert.equal(cardValue({ s: 0, v: '7' }), 7)
  const mv = [{ name: 'Burpees', u: 'reps' }, { name: 'Course', u: 'm' }, { name: 'SkiErg', u: 'cal' }, { name: 'Planche', u: 's' }]
  assert.equal(cardTask({ s: 0, v: '9' }, mv).text, '9 burpees')
  assert.equal(cardTask({ s: 1, v: '9' }, mv).n, 90)
  assert.equal(cardTask({ s: 3, v: 'K' }, mv).text, '50 s · Planche')
  assert.ok(cardTask({ joker: true }, mv).joker)
})
test('lecture du bloc du générateur', () => {
  const m = movesFromText('Jeu de cartes : ♥ Burpees · ♠ Kettlebell swings · ♦ SkiErg · ♣ Farmers carry')
  assert.equal(m[2].name, 'SkiErg'); assert.equal(m[2].u, 'cal'); assert.equal(unitOf('Farmers carry'), 'm'); assert.equal(m[1].u, 'reps')
  const s = generateSession({ people: [{ name: 'A', level: 'moy', sex: 'M' }, { name: 'B', level: 'moy', sex: 'F' }], minutes: 30, goal: 'cardio', equip: ['kb', 'ski'], seed: 3, force: 'cartes' })
  assert.equal(s.game.moves.length, 4); assert.ok(s.game.moves.every(x => x.name && x.u))
})
test('dés', () => {
  assert.equal(diceTask(4, 6).text, '30 kettlebell swings')
  assert.equal(diceTask(3, 2).text, '10 cal · SkiErg')
  assert.ok(diceTask(6, 1).joker)
})
test('roue : pondération et angle', () => {
  const items = ['a', 'b'], r = rngOf(7); let n0 = 0
  for (let i = 0; i < 2000; i++) if (spinWheel(items, { 0: 3 }, r) === 0) n0++
  assert.ok(n0 > 300 && n0 < 500, String(n0))   // poids 1/4 contre 1 → environ 20 %
  const a = wheelAngle(2, 8, 100); assert.ok(a > 100 + 360 * 4); assert.equal(((a % 360) + 360) % 360, 360 - 2.5 * 45)
})
test('bilan et tours', () => {
  const t = tally([{ move: 'Burpees', n: 9, u: 'reps' }, { move: 'Burpees', n: 5, u: 'reps' }, { move: 'Course', n: 200, u: 'm' }, { text: 'joker' }])
  assert.equal(t[0].txt, '200 m · Course'); assert.equal(t[1].n, 14)
  assert.equal(turnOf(['P', 'L'], 3), 'L'); assert.equal(turnOf([], 1), null)
})
