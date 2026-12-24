// Séance en direct avec l'Apple Watch (et la Live Activity de l'iPhone).
// Le téléphone qui affiche le chrono publie « l'écran montre » (live_view) : titre, minuteurs, boutons.
// La montre l'affiche et renvoie les boutons touchés (live_taps) ; le chrono les applique avec l'heure du tap.
// La FC de chaque athlète arrive dans live_hr (toutes les 3 s) et s'affiche avec sa zone.
import { SEGS, STATION, planRelays, relayObjective, fmtU, fmt, lapTargets } from './hyrox.js'
import { nextIdx, segStart, relObj, isRelay4, relayOwner } from './session.js'

const other = w => w === 'A' ? 'B' : 'A'

/**
 * Écran montre d'une séance Hyrox (même logique que les boutons du chrono).
 * Renvoie { view, run } : view est envoyé à la montre, run[id](d, tRel) applique un bouton.
 */
// ph (phase, pour la montre) : 'run' course, 'rox' Roxzone, 'st' atelier, 'rest' récupération, 'trans' avant une étape
export function hyroxView(s, d, plan, who, duo, actions) {
  const R4 = isRelay4(s); if (R4) duo = false
  const names = R4 ? { A: who('A') || 'A', B: who('B') || 'B', C: who('C') || 'C', D: who('D') || 'D' } : { A: who('A') || 'A', B: duo ? who('B') || 'B' : null }
  const base = { v: 1, names, t0: d.startedAt || null }
  const run = {}
  const btn = (id, label, tone, sub, fn) => { run[id] = fn; return { id, label, tone, sub: sub || null } }
  if (d.startedAt == null) return { view: { ...base, k: 'start', title: 'Prêt', sub: 'Simulation Hyrox', btn: [btn('start', 'Départ', 'green', null, (x, t, abs) => actions.start(x, abs))] }, run }
  const i = nextIdx(d)
  if (i < 0) return { view: { ...base, k: 'done', title: 'Terminé', sub: null, done: true, end: d.startedAt + d.cp[d.cp.length - 1], btn: [] }, run }
  const g = SEGS[i], st = g.type === 'st' ? g : g.type === 'rox' && g.dir === 'in' ? SEGS[i + 1] : null
  const rels = st ? d.relays[st.id] || [] : []
  const open = rels.length && rels[rels.length - 1].e == null ? rels[rels.length - 1] : null
  const pr = st ? planRelays(plan, st.id) : []
  const nextPlanned = pr[rels.length] || null
  const nm = w => names[w] || w
  // Tours de piste (plan.laps) : un pointage par tour, avec l'objectif du tour ; le dernier tour se termine par « Fin course »
  const LT = g.type === 'run' ? lapTargets(plan, g.id) : null
  const lapsT = LT ? ((d.laps || {})[g.id] || []) : []
  const lapN = LT ? Math.min(lapsT.length, LT.length - 1) : 0
  const lapStart = LT && lapN > 0 ? lapsT[lapN - 1] : null
  const k = i + ':' + rels.length + ':' + (open ? 1 : 0) + (LT ? ':' + lapN : '')
  const B = []
  if (g.type === 'run' && LT && lapN < LT.length - 1) {
    B.push(btn('lap', 'Tour ' + (lapN + 1) + '/' + LT.length, 'plain', 'objectif ' + fmt(LT[lapN]), null))
    B.push(btn('end', 'Fin course ' + (g.k + 1), 'plain', '→ Rox', null))
  } else if (g.type === 'run') B.push(btn('end', 'Fin course ' + (g.k + 1), 'plain', '→ Rox', x => actions.endSegment(x, null)))
  else if (g.type === 'rox' && g.dir === 'out') B.push(btn('end', 'Départ course ' + (g.k + 2), 'plain', 'fin du Rox', null))
  else if (g.type === 'rox' && !duo) B.push(btn('end', 'Début ' + STATION[st.id].label, 'plain', 'tapis d’entrée', null))
  else if (g.type === 'rox') { const f = (pr[0] && pr[0].w) || 'A'; [f, other(f)].forEach(w => B.push(btn('rox:' + w, 'Départ ' + nm(w), w, w === f ? 'prévu' : 'hors plan', null))) }
  else if (!duo) B.push(btn('end', 'Fin ' + STATION[st.id].label, 'red', '→ Rox', null))
  else if (open) {
    const w2 = other(open.w)
    // Dernier relais du plan en cours : le bouton principal (et le bouton Action / double tape) termine l'atelier
    const last = pr.length > 0 && rels.length >= pr.length
    const swapB = btn('swap:' + w2, 'Relais → ' + nm(w2), w2, nextPlanned ? (nextPlanned.w === w2 ? 'prévu ' + nextPlanned.label : 'hors plan') : 'au-delà du plan', null)
    const exitB = btn('exit', last ? 'Fin ' + STATION[st.id].label : 'Sortie atelier', 'red', last ? 'dernier relais du plan' : null, null)
    if (last) B.push(exitB, swapB); else B.push(swapB, exitB)
    B.push(btn('stop', 'Pause relais', 'plain', null, null))
  } else { const f = (nextPlanned && nextPlanned.w) || 'A'; [f, other(f)].forEach(w => B.push(btn('rel:' + w, 'Départ ' + nm(w), w, w === f && nextPlanned ? nextPlanned.label : null, null))); B.push(btn('exit', 'Sortie atelier', 'red', null, null)) }
  // Actions (toutes reçoivent la copie des données et le temps relatif au départ)
  for (const id of Object.keys(run)) {
    const [a, w] = id.split(':')
    run[id] = a === 'lap' ? (x, t) => actions.lap(x, t) : a === 'end' ? (x, t) => actions.endSegment(x, t) : a === 'rox' ? (x, t) => actions.roxStart(x, t, w, plan) : a === 'rel' ? (x, t) => actions.startRelay(x, t, w, plan)
      : a === 'swap' ? (x, t) => actions.swapRelay(x, t, w, plan) : a === 'exit' ? (x, t) => actions.exitStation(x, t) : a === 'stop' ? (x, t) => actions.stopRelay(x, t) : run[id]
  }
  const u = st ? (plan.strat[st.id] || {}).u : null
  // Rappel du plan pour le relais en cours : quantité (40 m → 50 m) et consigne (allure 1:50/500, 5 sauts…)
  const cur = open ? pr[rels.length - 1] : null
  const note = cur && cur.w === open.w && cur.notes && cur.notes.length ? cur.notes.join(', ') : null
  const relInfo = open ? { w: open.w, s: d.startedAt + open.s, T: relObj(d, plan, st.id, rels.length - 1, open) || null, amt: [open.a != null ? fmtU(open.a, u) + ' → ' + fmtU(open.b, u) : null, note].filter(Boolean).join(' · ') || null } : null
  const nx = open ? pr[rels.length] : null
  const since = relInfo ? relInfo.s : d.startedAt + (lapStart != null ? lapStart : segStart(d, i))
  // Plan de passage : temps cumulé prévu à la fin du segment en cours, et avance (-) / retard (+) au dernier pointage
  const cum = j => SEGS.slice(0, j).reduce((a, x) => a + (+plan.obj[x.id] || 0), 0)
  let pass = cum(i + 1) || null, gap = i > 0 && cum(i) ? Math.round(segStart(d, i) / 1000 - cum(i)) : null
  if (LT) {   // pendant une course en tours : temps prévu à la fin du tour, écart au dernier tour pointé
    const lapCum = n => cum(i) + LT.slice(0, n).reduce((a, b) => a + b, 0)
    pass = Math.round(lapCum(lapN + 1)) || null
    if (lapN > 0) gap = Math.round(lapStart / 1000 - lapCum(lapN))
  }
  // Projection du temps final : plan total corrigé de l'avance / du retard au dernier pointage
  const tot = cum(SEGS.length) || null
  const proj = tot && gap != null ? Math.round(tot + gap) : tot && i === 0 ? tot : null
  // Relais à 4 : nom de l'athlète en piste, et annonce du passage de relais
  const onW = R4 ? relayOwner(g.k) : null, nextG = SEGS[i + 1], nextW = R4 && nextG ? relayOwner(nextG.k) : null
  const r4next = R4 && nextG ? 'Ensuite : ' + nextG.label + (nextW !== onW ? ' · relais → ' + nm(nextW) : '') : null
  return { view: { ...base, k, since, proj, tot, title: g.label + (LT ? ' · tour ' + (lapN + 1) + '/' + LT.length : '') + (R4 ? ' · ' + nm(onW) : ''), on: onW, sub: [g.sub, st && duo && pr.length ? 'relais ' + Math.min(rels.length + (open ? 0 : 1), Math.max(pr.length, rels.length + 1)) + '/' + pr.length : null].filter(Boolean).join(' · ') || null,
    seg0: d.startedAt + (lapStart != null ? lapStart : segStart(d, i)), segT: LT ? Math.round(LT[lapN]) : plan.obj[g.id] || null, rel: relInfo, pass, gap, ph: g.type,
    next: LT && lapN < LT.length - 1 ? 'Ensuite : tour ' + (lapN + 2) + '/' + LT.length : r4next ? r4next : nx ? 'Ensuite : ' + nm(nx.w) + ' ' + nx.label + (nx.notes && nx.notes.length ? ' · ' + nx.notes.join(', ') : '') : SEGS[i + 1] ? 'Ensuite : ' + SEGS[i + 1].label : null,
    btn: B }, run }
}

/** Écran montre d'une séance spécifique (étapes) : départ, relais, terminé, récupération */
export function customView(s, who, { stepLabel, exLabel, relaysOf, team }) {
  const d = s.data, steps = d.steps || [], duo = !!(s.athletes && s.athletes.B)
  const names = { A: who('A') || 'A', B: duo ? who('B') || 'B' : null }
  const base = { v: 1, names, t0: d.startedAt || null }
  const run = {}
  const btn = (id, label, tone, sub, fn) => { run[id] = fn; return { id, label, tone, sub: sub || null } }
  if (d.startedAt == null) return { view: { ...base, k: 'start', title: 'Prêt', sub: steps.length + ' étape(s)', btn: [btn('start', 'Départ', 'green', null, (x, t, abs) => ({ ...x, startedAt: abs }))] }, run }
  const cur = steps.findIndex(x => x.e == null)
  if (cur < 0) return { view: { ...base, k: 'done', title: 'Terminé', done: true, end: d.startedAt + Math.max(0, ...steps.map(x => x.e || 0)), btn: [] }, run }
  const st = steps[cur], prev = cur > 0 ? steps[cur - 1] : null
  const relayable = duo && st.w === 'AB' && !st.auto && !st.window && !st.hold
  const open = st.relays && st.relays.length && st.relays[st.relays.length - 1].e == null ? st.relays[st.relays.length - 1] : null
  const plan = relaysOf(st.ex)
  const k = cur + ':' + (st.s == null ? 's' : 'e') + ':' + ((st.relays || []).length)
  const B = []
  const set = f => (x, t) => { x = JSON.parse(JSON.stringify(x)); f(x.steps[cur], t); return x }
  let rest = null
  if (st.s == null) {
    if (prev && prev.e != null && (prev.window || prev.rest)) rest = prev.window ? d.startedAt + prev.s + prev.window * 1000 : d.startedAt + prev.e + prev.rest * 1000
    if (relayable) { const f = (plan[0] || {}).w || 'A'; [f, other(f)].forEach(w => B.push(btn('go:' + w, 'Départ ' + names[w], w, null, set((x, t) => { x.s = t; x.relays = [{ w, s: t, e: null }] })))) }
    else B.push(btn('go', 'Démarrer', 'green', exLabel(st), set((x, t) => { x.s = t })))
  } else if (open) {
    const w2 = other(open.w), n = st.relays.length, nx = plan[n]
    B.push(btn('swap:' + w2, 'Relais → ' + names[w2], w2, nx ? (nx.w === w2 ? 'prévu ' + nx.label : 'hors plan') : null, set((x, t) => { const rs = x.relays; rs[rs.length - 1].e = t; rs.push({ w: w2, s: t, e: null }) })))
    B.push(btn('fin', 'Terminé', 'red', null, set((x, t) => { const rs = x.relays; rs[rs.length - 1].e = t; x.e = t })))
  } else if (!(st.auto && st.target && st.target.time)) B.push(btn('fin', 'Terminé', 'red', null, set((x, t) => { x.e = t })))
  const T = open && team && STATION[st.ex] ? relayObjective(team, st.ex, st.relays.length - 1, open.w) : null
  const since = open ? d.startedAt + open.s : st.s != null ? d.startedAt + st.s : prev && prev.e != null ? d.startedAt + prev.e : d.startedAt
  return { view: { ...base, k, since, title: stepLabel(st), sub: (duo ? (st.w === 'AB' ? 'Les deux' : names[st.w]) + ' · ' : '') + 'étape ' + (cur + 1) + '/' + steps.length,
    seg0: st.s != null ? d.startedAt + st.s : null, segT: (st.target && st.target.time) || null, countdown: !!(st.auto && st.target && st.target.time),
    rel: open ? { w: open.w, s: d.startedAt + open.s, T: T || null } : null, rest,
    ph: st.s == null ? (rest ? 'rest' : 'trans') : st.ex === 'run' ? 'run' : 'st',
    next: steps[cur + 1] ? 'Ensuite : ' + stepLabel(steps[cur + 1]) : null, btn: B }, run }
}

/** Applique un tap de la montre « k|id » s'il correspond encore à l'écran courant.
 * by = identifiant de la personne qui a tapé (montre de l'athlète) : sert à fusionner les pointages des deux partenaires.
 * Règle de fusion (version 2) : deux pointages de la même étape par deux personnes différentes
 *  - écart < 10 % de la durée de l'étape (ou < 3 s) : le premier reçu est gardé, l'autre ignoré ;
 *  - écart plus grand : le premier est appliqué et l'écart est noté dans d.conflicts (à confirmer après la séance).
 * « next » (montre hors ligne) = bouton principal de l'écran actuel. */
export function applyTap(cur, d, action, atMs, by) {
  let [k, id] = String(action).split('|')
  if (!cur) return null
  if (id === 'next') id = cur.view.btn && cur.view.btn[0] ? cur.view.btn[0].id : null
  const log = Array.isArray(d.tapLog) ? d.tapLog : []
  const done = nd => {
    if (!nd) return null
    const entry = { k: cur.view.k, id, at: atMs, since: cur.view.since || d.startedAt || atMs, by: by || null, title: cur.view.title || '' }
    return { ...nd, tapLog: [...(Array.isArray(nd.tapLog) ? nd.tapLog : log), entry].slice(-80) }
  }
  const conflict = (L, label) => ({ ...d, conflicts: [...(d.conflicts || []), { k: L.k, label: label || L.title || '', a: { by: L.by, at: L.at }, b: { by, at: atMs }, since: L.since }] })
  const near = L => { const dur = Math.max(0, Math.max(L.at, atMs) - L.since); return Math.abs(atMs - L.at) <= Math.max(3000, 0.1 * dur) }
  // 1. Tap sur l'écran courant
  if (k === cur.view.k && id && cur.run[id]) return done(cur.run[id](d, d.startedAt != null ? Math.max(0, atMs - d.startedAt) : 0, atMs))
  // 2. La même étape a déjà été pointée par l'autre partenaire : doublon (ignoré) ou écart à confirmer
  if (by) {
    const L = [...log].reverse().find(e => e.k === k && e.by && e.by !== by)
    if (L) return near(L) ? null : (d.conflicts || []).some(c => c.k === L.k && c.b.by === by) ? null : conflict(L)
  }
  // 3. Écran déjà dépassé mais tap postérieur au début de l'état actuel (montre un moment hors ligne) : appliqué
  if (id && cur.run[id] && cur.view.since && atMs >= cur.view.since + 2000) return done(cur.run[id](d, d.startedAt != null ? Math.max(0, atMs - d.startedAt) : 0, atMs))
  // 4. Tap ancien reçu en retard (montre hors ligne) : comparé à l'étape pointée par l'autre au plus près dans le temps
  if (by && atMs < (cur.view.since || 0)) {
    const C = log.filter(e => e.by && e.by !== by)
    if (!C.length) return null
    const L = C.reduce((p, q) => Math.abs(q.at - atMs) < Math.abs(p.at - atMs) ? q : p)
    if (near(L)) return null
    const dur = Math.max(1, L.at - L.since)
    if (Math.abs(atMs - L.at) > 0.5 * dur || (d.conflicts || []).some(c => c.k === L.k && c.b.by === by)) return null
    return conflict(L)
  }
  return null
}

/** Résout un écart : garde le temps de la personne choisie (remplace partout l'ancien temps relatif par le nouveau) */
export function resolveConflict(d, idx, pick) {
  const c = (d.conflicts || [])[idx]
  if (!c || c.done) return d
  const out = JSON.parse(JSON.stringify(d))
  out.conflicts[idx] = { ...c, done: pick }
  if (pick === 'b' && d.startedAt != null) {
    const from = Math.max(0, c.a.at - d.startedAt), to = Math.max(0, c.b.at - d.startedAt)
    const walk = (o, key) => {
      if (Array.isArray(o)) o.forEach((v, i) => { if (v === from) o[i] = to; else if (v && typeof v === 'object') walk(v) })
      else if (o && typeof o === 'object') for (const kk of Object.keys(o)) { if (['startedAt', 'tapLog', 'conflicts'].includes(kk)) continue; const v = o[kk]; if (v === from) o[kk] = to; else if (v && typeof v === 'object') walk(v) }
    }
    walk(out)
  }
  return out
}
export const openConflicts = d => ((d && d.conflicts) || []).map((c, i) => ({ ...c, i })).filter(c => !c.done)

export const ZONE_COLORS = ['#8e8e93', '#0a84ff', '#30d158', '#ff9f0a', '#ff453a']
export const ZONE_LABELS = ['Récup', 'Endurance', 'Tempo', 'Seuil', 'Max']
