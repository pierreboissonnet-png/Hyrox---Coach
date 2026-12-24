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

test('recalage sur les temps officiels', async () => {
  const { recalOfficial, undoOfficial, split } = await import('../src/lib/session.js')
  const cp = [405894,415597,637324,670078,968516,992776,1064370,1105316,1429287,1436710,1622034,1664390,1991692,2019923,2228456,2258433,2593202,2621953,2864342,2909883,3238709,3276019,3388981,3436943,3771743,3825742,4086899,4134138,4448230,4470515,4891593]
  const d = { ...emptyData(1), startedAt: 1, cp, relays: { ...emptyData(1).relays, ski: [{ w: 'A', s: 415597, e: 500000 }, { w: 'B', s: 500000, e: 637324 }] } }
  const off = { runs: [405, 299, 324, 328, 327, 325, 334, 325], st: [238, 99, 207, 207, 260, 106, 260, 391], rox: 423, total: 4851 }
  const nd = recalOfficial(d, off)
  assert.equal(nd.cp[30], 4851000)                      // 1:20:51
  assert.equal(split(nd, 2), 238)                       // SkiErg officiel
  assert.equal(nd.relays.ski[1].e, nd.cp[2])            // dernier relais recalé sur la fin de l'atelier
  assert.deepEqual(undoOfficial(nd).cp, cp)
})
