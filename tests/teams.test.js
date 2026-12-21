import test from 'node:test'
import assert from 'node:assert/strict'
import { hyroxView } from '../src/lib/live.js'
import { emptyData, actions, isRelay4, relayOwner, hrSlots, isDuoSession } from '../src/lib/session.js'
import { normPlan, SEGS } from '../src/lib/hyrox.js'

test('relais à 4 : athlète en piste et passage de relais', () => {
  const s = { athletes: { A: 'a', B: 'b', C: 'c', D: 'd' }, names: { A: 'Léa', B: 'Max', C: 'Zoé', D: 'Tom' }, data: { ...emptyData(1), relay4: true } }
  assert.equal(isRelay4(s), true); assert.equal(isDuoSession(s), false); assert.deepEqual(hrSlots(s), ['A', 'B', 'C', 'D'])
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(relayOwner), ['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D'])
  const who = w => s.names[w], plan = normPlan(null)
  let d = { ...s.data, startedAt: 1000 }
  let v = hyroxView(s, d, plan, who, true, actions).view
  assert.match(v.title, /Course 1 · Léa/)
  assert.equal(v.btn.length, 1)                       // pas de relais dans les ateliers
  // Jusqu'à la sortie du 2e atelier (Rox → Course 3) : on annonce le relais vers Max
  const j = SEGS.findIndex(g => g.id === 'ro2')
  d = { ...d, cp: d.cp.map((x, i) => i < j ? (i + 1) * 60e3 : null) }
  v = hyroxView(s, d, plan, who, true, actions).view
  assert.match(v.next, /relais → Max/)
  d = { ...d, cp: d.cp.map((x, i) => i <= j ? (i + 1) * 60e3 : null) }
  assert.match(hyroxView(s, d, plan, who, true, actions).view.title, /Course 3 · Max/)
})
test('duo inchangé', () => {
  const s = { athletes: { A: 'a', B: 'b' }, data: emptyData(1) }
  assert.equal(isRelay4(s), false); assert.equal(isDuoSession(s), true); assert.deepEqual(hrSlots(s), ['A', 'B'])
})
