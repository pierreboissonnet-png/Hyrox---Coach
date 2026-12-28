// Mode démo : même interface que l'API Supabase, données fictives gardées dans ce navigateur.
import seed from './demo-seed.json'

const KEY = 'hx-demo-db', ME = 'demo-me', P2 = 'demo-partner'
// Bilan partagé par la partenaire fictive (démo)
const DEMO_SHARED = [{ user_id: 'demo-partner', data: { exp: 'inter', run: { k5: 1500 }, st: { ski: 300, row: 290, wb: 360 }, self: { push: { state: 'charge', urgency: 3, cur: 80, target: 102 }, wb: { state: 'technique', urgency: 2 }, run: { state: 'vitesse', urgency: 2, cur: 330, target: 310 }, farm: { state: 'maitrise' } }, share: true } }]
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
const iso = d => new Date(d - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
const addDays = n => iso(new Date(Date.now() + n * 864e5))

function initial() {
  const team = { id: 'demo-team', name: 'Duo démo', division: 'open', category: 'mixte', invite_code: 'DEMO42', created_by: ME, created_at: new Date().toISOString(),
    plan: { strat: seed.strat } }
  const scaleHR = (h, k) => ({ t: h.t.map(x => Math.round(x * k)), bpm: h.bpm })
  return {
    profiles: [
      { id: ME, display_name: 'Vous (démo)', sex: 'M', birth_year: 1986, weight_kg: 80, height_cm: 180, hr_max: 190, hr_zones: [95, 131, 144, 157, 170], consent_health: true, consent_ai: true },
      { id: 'demo-sam', display_name: 'Sam (démo)', sex: 'M', birth_year: 1982, weight_kg: 85, height_cm: 182, hr_max: 185, hr_zones: [0, 0, 0, 0, 0], consent_health: false, consent_ai: false },
      { id: 'demo-jo', display_name: 'Jo (démo)', sex: 'F', birth_year: 1994, weight_kg: 58, height_cm: 165, hr_max: 195, hr_zones: [0, 0, 0, 0, 0], consent_health: false, consent_ai: false },
      { id: P2, display_name: 'Alex (démo)', sex: 'F', birth_year: 1990, weight_kg: 62, height_cm: 168, hr_max: 196, hr_zones: [95, 114, 135, 154, 173], consent_health: false, consent_ai: false },
    ],
    teams: [team, { id: 'demo-hh', kind: 'groupe', name: 'Team HH12 (démo)', division: 'open', category: 'mixte', invite_code: 'HH1212', plan: {}, created_by: ME, created_at: new Date(Date.now() - 20 * 864e5).toISOString() },
      { id: 'demo-old', name: 'Ancien duo (démo)', division: 'open', category: 'homme', invite_code: 'OLD123', plan: {}, created_by: ME, created_at: '2025-01-10T10:00:00Z' }],
    team_members: [...[ME, P2, 'demo-sam', 'demo-jo'].map((u, i) => ({ team_id: 'demo-hh', user_id: u, joined_at: new Date(Date.now() - (20 - i) * 864e5).toISOString(), left_at: null })),
      { team_id: 'demo-old', user_id: ME, joined_at: '2025-01-10T10:00:00Z', left_at: '2026-03-01T10:00:00Z' }, { team_id: 'demo-old', user_id: 'demo-sam', joined_at: '2025-01-11T10:00:00Z', left_at: null },{ team_id: team.id, user_id: ME, joined_at: team.created_at, left_at: null }, { team_id: team.id, user_id: P2, joined_at: team.created_at, left_at: null }],
    races: [
      { id: 'r1', user_id: ME, team_id: team.id, name: 'Hyrox démo', city: 'Paris', race_date: addDays(27), format: 'duo', division: 'open', category: 'mixte', goal_seconds: 5100, result_seconds: null, notes: '' },
      { id: 'r2', user_id: ME, team_id: null, name: 'Hyrox solo démo', city: 'Lyon', race_date: addDays(110), format: 'solo', division: 'open', category: 'homme', goal_seconds: 5700, result_seconds: null, notes: '' },
      { id: 'r3', user_id: ME, team_id: 'demo-hh', name: 'Spartan Hurricane Heat (démo)', city: '', race_date: addDays(270), format: 'solo', division: 'open', category: 'homme', goal_seconds: null, result_seconds: null, notes: '', sport: 'ocr', variant: 'hh12', priority: 'B' },
    ],
    sessions: [
      { id: 's1', owner: ME, team_id: team.id, keeper_code: 'SIM001', timekeeper: null, names: { A: 'Vous (démo)', B: 'Alex (démo)' }, name: 'Simulation (démo)', session_date: addDays(-16), kind: 'simulation', athletes: { A: ME, B: P2 }, data: seed.s1, created_at: new Date(Date.now() - 16 * 864e5).toISOString() },
      { id: 's3', owner: ME, team_id: null, name: 'Force + SkiErg (démo)', session_date: addDays(-1), kind: 'entrainement', athletes: { A: ME, B: null }, names: { A: 'Vous (démo)' }, keeper_code: 'SPE003', timekeeper: null, plan: null, data: demoCustom(), created_at: new Date(Date.now() - 864e5).toISOString() },
      { id: 's2', owner: ME, team_id: team.id, keeper_code: 'ENT002', timekeeper: null, names: { A: 'Vous (démo)', B: 'Alex (démo)' }, name: 'Entraînement (démo)', session_date: addDays(-2), kind: 'entrainement', athletes: { A: ME, B: P2 }, data: seed.s2, created_at: new Date(Date.now() - 2 * 864e5).toISOString() },
    ],
    hr_series: [
      { session_id: 's3', user_id: ME, t: seed.hr.A.t.filter(x => x <= 3300), bpm: seed.hr.A.bpm.slice(0, seed.hr.A.t.filter(x => x <= 3300).length), source: 'Exemple fictif', offset_s: 0 },
      { session_id: 's2', user_id: ME, ...seed.hr.A, source: 'Exemple fictif', offset_s: 0 },
      { session_id: 's2', user_id: P2, ...seed.hr.B, source: 'Exemple fictif', offset_s: 0 },
      { session_id: 's1', user_id: ME, ...scaleHR(seed.hr.A, 1.04), source: 'Exemple fictif', offset_s: 0 },
    ],
    journal: [
      { id: 'tpl1', user_id: ME, kind: 'workout', day: addDays(-3), data: { name: 'Force + SkiErg', blocks: demoCustom().blocks } },
      // Entraînements de l'app Santé en attente de tri (version 2.4)
      ...[['Course à pied', 'run', -1, 7, 2950, 8.4, 612, 151], ['Vélo', 'bike', -2, 18, 3600, 21.5, 540, 128], ['Renforcement musculaire', 'other', -4, 12, 2400, null, 310, 118]].map(([name, ex, d, h, dur, km, kcal, hr]) => {
        const a = new Date(addDays(d) + 'T' + String(h).padStart(2, '0') + ':15:00').getTime()
        return { id: uid(), user_id: ME, kind: 'hk-pending', day: addDays(d), data: { extId: 'hk-' + a + '-' + name.slice(0, 20), name, ex, dur, a, b: a + dur * 1000, km, kcal, hr } } }),
      ...[82.4, 82.0, 81.7, 81.9, 81.2, 80.8, 80.5].map((w, i) => ({ id: uid(), user_id: ME, kind: 'weight', day: addDays(-6 * (6 - i) * 2), data: { kg: w, fat: 17 - i * 0.3 } })),
      { id: uid(), user_id: ME, kind: 'blood', day: addDays(-40), data: { ferritine: 85, hb: 15.1, vitd: 24, crp: 1.2, ck: 260 } },
      ...[[412, '23:40', 4], [365, '00:35', 2], [448, '23:10', 4], [391, '23:55', 3], [470, '22:50', 5], [330, '01:10', 2], [425, '23:20', 3], [455, '23:05', 4], [402, '23:45', 3], [380, '00:20', 3]].map(([m, bed, q], i) => ({ id: uid(), user_id: ME, kind: 'sleep', day: addDays(-i), data: { asleep: m, bed, wake: (() => { const [h, mm] = bed.split(':').map(Number); const t = (h * 60 + mm + m + 15) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') })(), quality: q } })),
      { id: uid(), user_id: ME, kind: 'wellbeing', day: addDays(-1), data: { fatigue: 3, sleep: 4, soreness: 2, mood: 4 } },
    ],
    coach_feedback: [],
    bug_reports: [],
  }
}
// Séance spécialisée fictive (déjà réalisée)
function demoCustom() {
  const B = [
    { ex: 'run', name: '', sets: 1, rest: 60, w: 'A', target: { meters: 1000, time: 270 }, note: 'allure course' },
    { ex: 'ski', name: '', sets: 3, rest: 60, w: 'A', target: { meters: 250, time: 55 }, note: '' },
    { ex: 'squat', name: '', sets: 4, rest: 120, w: 'A', target: { reps: 6, load: 80 }, note: 'tempo 3-1-1' },
    { ex: 'wb', name: '', sets: 2, rest: 90, w: 'A', target: { reps: 30, load: 6 }, note: 'sans pause' },
    { ex: 'bench', name: '', sets: 3, rest: 120, w: 'A', target: { reps: 8, load: 60 }, note: '' },
    { ex: 'plank', name: '', sets: 1, rest: 0, w: 'A', target: { time: 60 }, note: '' },
  ]
  const done = { run: [{ meters: 1000, time: 262, rpe: 7 }], ski: [{ meters: 250, time: 53, rpe: 8 }, { meters: 250, time: 56, rpe: 8 }, { meters: 250, time: 58, rpe: 9 }],
    squat: [{ reps: 6, load: 80, rpe: 7 }, { reps: 6, load: 80, rpe: 8 }, { reps: 6, load: 80, rpe: 8 }, { reps: 6, load: 80, rpe: 9 }], wb: [{ reps: 30, load: 6, rpe: 8 }, { reps: 26, load: 6, rpe: 9 }],
    bench: [{ reps: 8, load: 60, rpe: 7 }, { reps: 8, load: 60, rpe: 8 }, { reps: 7, load: 60, rpe: 9 }], plank: [{ time: 65, rpe: 6 }] }
  const steps = []; let t = 20000
  B.forEach((b, g) => { for (let k = 0; k < b.sets; k++) { const dn = done[b.ex][k], dur = dn.time || ({ squat: 35, bench: 30, wb: 75 }[b.ex] || 40); const st = { g, set: k + 1, of: b.sets, ex: b.ex, name: '', rest: b.rest, w: 'A', target: { ...b.target }, note: b.note, s: t, e: t + dur * 1000, done: { ...dn, time: undefined } }; delete st.done.time; steps.push(st); t += dur * 1000 + b.rest * 1000 } })
  return { format: 'custom', title: 'Force + SkiErg', startedAt: Date.now() - 864e5, steps, blocks: B, note: '' }
}
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.profiles) return d } catch {} const d = initial(); save(d); return d }
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)) } catch {} }
let db = null
const D = () => db || (db = load())
const commit = () => save(D())
const wait = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v ?? null))), 30))
let authCb = null, user = null
try { user = localStorage.getItem('hx-demo-auth') ? { id: ME, email: 'demo@exemple.fr' } : null } catch {}

export const demoApi = {
  demo: true,
  // Mode spectateur (démo) : lien fictif, encouragements et tchat d'exemple sur les séances terminées
  spectate: (() => {
    const links = {}
    const sample = sid => {
      const t = Date.now() - 3 * 3600e3, at = m => new Date(t + m * 60e3).toISOString()
      return [
        { id: 1, session_id: sid, kind: 'enc', viewer: 'v1', name: 'Papa', body: 'Bonne course mon grand ❤️🏁', to_slot: 'AB', seg: 'Avant le départ', race_s: null, shown: { A: at(6) }, hidden: false, created_at: at(0) },
        { id: 2, session_id: sid, kind: 'enc', viewer: 'v2', name: 'Thomas', body: 'Les bras 😂😂', to_slot: 'B', seg: 'Sled Pull', race_s: 1610, shown: { B: at(29) }, hidden: false, created_at: at(28) },
        { id: 3, session_id: sid, kind: 'enc', viewer: 'v3', name: 'Julie', body: 'Vous êtes au top 👏', to_slot: 'AB', seg: 'Burpees Broad Jump', race_s: 2120, shown: { A: at(37), B: at(37) }, hidden: false, created_at: at(36) },
        { id: 4, session_id: sid, kind: 'enc', viewer: 'v4', name: 'Marine', body: 'Allez les chatons, on lâche rien ! 🔥💪', to_slot: 'AB', seg: 'Course 5', race_s: 2290, shown: { A: at(40) }, hidden: false, created_at: at(39) },
        { id: 5, session_id: sid, kind: 'chat', viewer: 'v3', name: 'Julie', body: "Je les vois passer en Roxzone, Pierre a l'air frais 😄", seg: 'Course 4', race_s: 1852, hidden: false, created_at: at(31) },
        { id: 6, session_id: sid, kind: 'chat', viewer: 'v2', name: 'Thomas', body: 'Quelle poussée 🚀', seg: 'Sled Push', race_s: 1100, hidden: false, created_at: at(19) },
        { id: 7, session_id: sid, kind: 'chat', viewer: 'v1', name: 'Papa', body: 'BRAVO !!! 🏁❤️', seg: 'Arrivée', race_s: 4541, hidden: false, created_at: at(76) },
      ]
    }
    const msgs = {}
    return {
      get: sid => wait(links[sid] || null),
      create: sid => { links[sid] = { session_id: sid, token: 'demoSuiviEnDirect2026', revoked: false, opts: { hr: true, plan: true, enc: true, chat: true } }; return wait(links[sid]) },
      update: (sid, patch) => { Object.assign(links[sid], patch); return wait(links[sid]) },
      msgs: sid => { const s = D().sessions.find(x => x.id === sid), d = s && s.data, done = d && Array.isArray(d.cp) && d.cp[d.cp.length - 1] != null; msgs[sid] = msgs[sid] || (done ? sample(sid) : []); return wait(msgs[sid]) },
      hide: (id, hidden) => { Object.values(msgs).forEach(L => L.forEach(m => { if (m.id === id) m.hidden = hidden })); return wait({ id, hidden }) },
      viewers: () => wait([{ name: 'Marine', seen_at: new Date().toISOString() }, { name: 'Julie', seen_at: new Date().toISOString() }]),
      urls: () => wait({}),
    }
  })(),
  reset() { db = initial(); commit() },
  auth: {
    user: async () => user,
    onChange(cb) { authCb = cb; return () => { authCb = null } },
    async signUp() { return this.signIn() },
    async signIn() { user = { id: ME, email: 'demo@exemple.fr' }; try { localStorage.setItem('hx-demo-auth', '1') } catch {} authCb && authCb(user); return user },
    async reset() {}, async setPassword() {},
    async signOut() { user = null; try { localStorage.removeItem('hx-demo-auth') } catch {} authCb && authCb(null) },
  },
  profiles: {
    get: id => wait(D().profiles.find(p => p.id === id)),
    create: id => wait(D().profiles.find(p => p.id === id)),
    many: ids => wait(D().profiles.filter(p => ids.includes(p.id))),
    update(id, patch) { const p = D().profiles.find(x => x.id === id); Object.assign(p, patch); commit(); return wait(p) },
  },
  teams: {
    list() {
      const d = D()
      const mine = d.teams.filter(t => d.team_members.some(m => m.team_id === t.id && m.user_id === ME))
      return wait(mine.map(t => ({ ...t, members: d.team_members.filter(m => m.team_id === t.id).map(m => ({ ...m, profile: d.profiles.find(p => p.id === m.user_id) })) })))
    },
    create(name, division, category, kind = 'duo') {
      const t = { id: uid(), kind, name, division, category, invite_code: Math.random().toString(36).slice(2, 8).toUpperCase(), plan: {}, created_by: ME, created_at: new Date().toISOString() }
      D().teams.push(t); D().team_members.push({ team_id: t.id, user_id: ME, joined_at: t.created_at, left_at: null }); commit(); return wait(t.id)
    },
    async join(code) {
      const t = D().teams.find(x => x.invite_code === code.trim().toUpperCase())
      if (!t) throw new Error('Code inconnu')
      const m = D().team_members.find(x => x.team_id === t.id && x.user_id === ME)
      if (m) { m.left_at = null; commit(); return t.id }
      throw new Error('Ce duo a déjà ses deux membres : créez une nouvelle équipe avec votre nouveau partenaire')
    },
    // Fil et direct du groupe (démo) : séances fictives des autres membres
    feed(id) {
      const d = D(), ids = d.team_members.filter(m => m.team_id === id && !m.left_at).map(m => m.user_id)
      const nm = u => (d.profiles.find(p => p.id === u) || {}).display_name || '?'
      const mine = d.sessions.filter(s => s.owner === ME && s.session_date <= addDays(0)).map(s => ({ id: s.id, user_id: ME, display_name: nm(ME), name: s.name, session_date: s.session_date, kind: s.kind, data: s.data, team_id: s.team_id }))
      const fake = [['demo-sam', 'Ruck 8 km', -1, 'entrainement'], [P2, 'Footing 45 min', -2, 'entrainement'], ['demo-jo', 'Burpees + portés', -3, 'entrainement'], ['demo-sam', 'Côtes x10', -5, 'entrainement'], ['demo-jo', 'Sortie longue 14 km', -6, 'entrainement'], [P2, 'Simulation Hyrox', -9, 'simulation']]
        .filter(([u]) => ids.includes(u)).map(([u, n, k, kind], i) => ({ id: 'f' + i, user_id: u, display_name: nm(u), name: n, session_date: addDays(k), kind, data: { format: 'custom', startedAt: Date.now() + k * 864e5, steps: [{ ex: 'run', s: 0, e: 2400e3 }] }, team_id: null }))
      return wait(ids.includes(ME) ? [...mine, ...fake].sort((a, b) => b.session_date.localeCompare(a.session_date)) : [])
    },
    live(id) {
      if (id !== 'demo-hh') return wait([])
      const t0 = Date.now() - 23 * 60e3
      return wait([{ id: 'live1', user_id: 'demo-sam', display_name: 'Sam (démo)', name: 'Ruck 12 km', athletes: { A: 'demo-sam' }, names: { A: 'Sam (démo)' }, plan: null, updated_at: new Date().toISOString(),
        data: { format: 'custom', startedAt: t0, steps: [{ ex: 'run', set: 1, of: 1, s: 0, e: 600e3 }, { ex: 'ruck', set: 1, of: 1, s: 600e3, e: null }, { ex: 'burp', set: 1, of: 1, s: null, e: null }] } }])
    },
    async planSession(id, name, date, data) {
      const d = D(), M = d.team_members.filter(m => m.team_id === id && !m.left_at)
      for (const m of M) if (m.user_id === ME) d.sessions.push({ id: uid(), owner: ME, team_id: id, name, session_date: date, kind: 'entrainement', athletes: { A: ME, B: null }, names: { A: 'Vous (démo)' }, timekeeper: null, keeper_code: uid().slice(0, 6).toUpperCase(), plan: null, data: { ...data, byTeam: id }, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      commit(); return wait(M.length)
    },
    leave(id) { const m = D().team_members.find(x => x.team_id === id && x.user_id === ME); if (m) m.left_at = new Date().toISOString(); commit(); return wait(null) },
    update(id, patch) { const t = D().teams.find(x => x.id === id); Object.assign(t, patch); commit(); return wait(t) },
  },
  records: {
    publish: () => wait(null),
    board(keys) { const F = [['demo-me', 1], ['demo-partner', 0.93], ['demo-sam', 1.08], ['demo-jo', 1.02]]
      return wait(keys.flatMap(k => F.map(([u, f], i) => ({ user_id: u, key: k, value: k.startsWith('mois:') ? Math.round((k.endsWith(':n') ? 12 : 540) / f) : Math.round((k === 'hyrox:total' ? 5400 : k === 'run:1km' ? 290 : 240) * f), info: '' })))) },
  },
  races: {
    list: () => wait([...D().races].sort((a, b) => a.race_date.localeCompare(b.race_date))),
    save(r) { const d = D(); if (r.id) { Object.assign(d.races.find(x => x.id === r.id), r) } else { r = { ...r, id: uid() }; d.races.push(r) } commit(); return wait(r) },
    remove(id) { D().races = D().races.filter(x => x.id !== id); commit(); return wait(null) },
  },
  sessions: {
    list: () => wait([...D().sessions].sort((a, b) => b.session_date.localeCompare(a.session_date) || (b.created_at || '').localeCompare(a.created_at || ''))),
    get: id => wait(D().sessions.find(s => s.id === id)),
    save(s) { const d = D(); let row; if (s.id) { row = d.sessions.find(x => x.id === s.id); Object.assign(row, s) } else { row = { timekeeper: null, ...s, id: uid(), keeper_code: Math.random().toString(36).slice(2, 8).toUpperCase(), created_at: new Date().toISOString() }; d.sessions.push(row) } row.updated_at = new Date().toISOString(); commit(); return wait(row) },
    async claim(code) { const s = D().sessions.find(x => x.keeper_code === String(code).trim().toUpperCase()); if (!s) throw new Error('Code de pointage inconnu'); s.timekeeper = ME; commit(); return s.id },
    setKeeper(id, u) { const s = D().sessions.find(x => x.id === id); s.timekeeper = u; commit(); return wait(s) },
    remove(id) { const d = D(); d.sessions = d.sessions.filter(x => x.id !== id); d.hr_series = d.hr_series.filter(x => x.session_id !== id); commit(); return wait(null) },
    subscribe() { return () => {} },
  },
  live: { publish: () => wait(null), hr: () => wait([]), pendingTaps: () => wait([]), claim: () => wait(null), subscribe() { return () => {} } },
  hr: {
    list: sid => wait(D().hr_series.filter(h => h.session_id === sid)),
    listMany: ids => wait(D().hr_series.filter(h => ids.includes(h.session_id))),
    save(row) { const d = D(); d.hr_series = d.hr_series.filter(h => !(h.session_id === row.session_id && h.user_id === row.user_id)); d.hr_series.push(row); commit(); return wait(row) },
    remove(sid, u) { const d = D(); d.hr_series = d.hr_series.filter(h => !(h.session_id === sid && h.user_id === u)); commit(); return wait(null) },
  },
  levels: {
    shared: ids => wait((D().shared_levels || DEMO_SHARED).filter(x => ids.includes(x.user_id))),
    share(u, data) { const d = D(); d.shared_levels = (d.shared_levels || DEMO_SHARED).filter(x => x.user_id !== u); d.shared_levels.push({ user_id: u, data }); commit(); return wait(null) },
    unshare(u) { const d = D(); d.shared_levels = (d.shared_levels || DEMO_SHARED).filter(x => x.user_id !== u); commit(); return wait(null) },
  },
  journal: {
    list: kind => wait(D().journal.filter(j => !kind || j.kind === kind).sort((a, b) => b.day.localeCompare(a.day))),
    add(e) { const r = { id: uid(), user_id: ME, created_at: new Date().toISOString(), ...e }; D().journal.push(r); commit(); return wait(r) },
    update(id, patch) { const r = D().journal.find(j => j.id === id); Object.assign(r, patch); commit(); return wait(r) },
    remove(id) { D().journal = D().journal.filter(j => j.id !== id); commit(); return wait(null) },
  },
  friends: (() => {
    let L = [{ id: 'demo-partner', display_name: 'Camille', via: 'duo', since: '2025-03-01T10:00:00Z', duo: 'Les Rox (démo)' }, { id: 'demo-f2', display_name: 'Julie', via: 'code', since: '2026-11-02T10:00:00Z', duo: null }]
    return {
      code: () => wait('HX-DEMO'),
      add: code => { if (!/^HX-?[A-Z0-9]{4}$/i.test(String(code).trim())) return Promise.reject(new Error('Code ami inconnu')); L = [...L, { id: 'demo-' + Date.now(), display_name: 'Thomas', via: 'code', since: new Date().toISOString(), duo: null }]; return wait('Thomas') },
      list: () => wait(L.slice()),
      remove: (me, id) => { L = L.filter(f => f.id !== id); return wait(null) },
    }
  })(),
  challenges: (() => {
    let L = [{ id: 'c1', title: '1 000 wall balls en décembre', kind: 'reps', unit: 'wall balls', target: 1000, starts: '2026-12-01', ends: '2026-12-31', code: 'DEMO42' }]
    const logs = { c1: [{ u: 'demo-me', n: 'Vous (démo)', a: 420 }, { u: 'demo-partner', n: 'Camille', a: 610 }, { u: 'demo-f2', n: 'Julie', a: 380 }] }
    return {
      list: () => wait(L), create: c => { const id = 'c' + Date.now(); L = [{ ...c, id, code: 'NEW123' }, ...L]; logs[id] = [{ u: 'demo-me', n: 'Vous (démo)', a: 0 }]; return wait(id) },
      join: () => Promise.reject(new Error('Code de défi inconnu')), invite: () => wait(null),
      board: cid => wait((logs[cid] || []).map(x => ({ user_id: x.u, display_name: x.n, total: x.a })).sort((a, b) => b.total - a.total)),
      log: (cid, uid, amount) => { const r = (logs[cid] || []).find(x => x.u === 'demo-me'); if (r) r.a += +amount; return wait(null) },
      leave: (cid) => { L = L.filter(c => c.id !== cid); return wait(null) },
    }
  })(),
  coaching: { list: () => wait([]), setCoach: () => Promise.reject(new Error('Indisponible en mode démo')), remove: () => wait(null), sessions: () => wait([]), races: () => wait([]), plan: () => Promise.reject(new Error('Indisponible en mode démo')) },
  strava: { async call(b) { if (b.op === 'status') return { connected: false, exports: [], app: null }; throw new Error('Strava n’est pas disponible en mode démo') } },
  health: {
    endpoint: () => location.origin + '/functions/v1/health-sync (démo : non disponible)',
    tokens: () => wait(D().health_tokens || []),
    addToken(hash, label) { const d = D(); d.health_tokens = d.health_tokens || []; const r = { id: uid(), label, created_at: new Date().toISOString(), last_used: null, last_summary: '' }; d.health_tokens.unshift(r); commit(); return wait(r) },
    removeToken(id) { D().health_tokens = (D().health_tokens || []).filter(t => t.id !== id); commit(); return wait(null) },
    samples: () => wait([]),
  },
  coach: {
    list: sid => wait(D().coach_feedback.filter(c => c.session_id === sid).reverse()),
    request(r) { const d = D(); d.coach_requests = d.coach_requests || []; const x = { id: uid(), no: d.coach_requests.length + 1, user_id: ME, status: 'new', created_at: new Date().toISOString(), ...r }; d.coach_requests.push(x); commit(); return wait({ id: x.id, no: x.no }) },
    requests: sid => wait((D().coach_requests || []).filter(r => r.session_id === sid)),
    globalRequests: () => wait([...(D().coach_requests || [])].filter(r => !r.session_id).reverse()),
    globalAnswers: () => wait([...D().coach_feedback].filter(c => c.scope === 'global').reverse()),
    allRequests: () => wait([...(D().coach_requests || [])].reverse()),
    setRequest(id, patch) { Object.assign((D().coach_requests || []).find(r => r.id === id), patch); commit(); return wait(null) },
    answer(req, content) { D().coach_feedback.push({ id: uid(), session_id: req.session_id, user_id: req.user_id, scope: req.session_id ? 'session' : 'global', content, model: 'Claude (analyse approfondie)', request_id: req.id, created_at: new Date().toISOString() }); Object.assign(D().coach_requests.find(r => r.id === req.id), { status: 'done' }); commit(); return wait(null) },
    save(row) { const r = { id: uid(), user_id: ME, created_at: new Date().toISOString(), scope: 'session', ...row }; D().coach_feedback.push(r); commit(); return wait(r) },
    async ask({ session_id, summary }) {
      // En démo, pas d'appel à Claude : réponse construite à partir des conseils automatiques
      const lines = (summary.insights || []).map(i => '• ' + i.text)
      const r = { id: uid(), session_id, user_id: ME, scope: 'session', content: '**Mode démo** : en production, ce texte est rédigé par Claude à partir des temps de la séance.\n\n' + (lines.join('\n') || 'Séance enregistrée.'), model: 'démo', created_at: new Date().toISOString() }
      D().coach_feedback.push(r); commit(); return wait(r)
    },
  },
  bugs: {
    list: () => wait([...D().bug_reports].reverse().map(({ img, ...b }) => ({ ...b, n_comments: (D().bug_comments || []).filter(c => c.bug_id === b.id).length }))),
    get: id => wait(D().bug_reports.find(b => b.id === id)),
    add(b) { const d = D(); const r = { id: uid(), no: d.bug_reports.length + 1, user_id: ME, status: 'new', note: '', analysis: '', updated_by: '', created_at: new Date().toISOString(), ...b, has_img: !!b.img }; d.bug_reports.push(r); commit(); return wait({ id: r.id, no: r.no }) },
    update(id, patch, by) { const r = D().bug_reports.find(x => x.id === id); Object.assign(r, patch, { updated_by: by || '', updated_at: new Date().toISOString() }); commit(); const { img, ...rest } = r; return wait(rest) },
    remove(id) { D().bug_reports = D().bug_reports.filter(x => x.id !== id); commit(); return wait(null) },
    comments: id => wait((D().bug_comments || []).filter(c => c.bug_id === id)),
    comment(id, text, pseudo, fromAdmin, img) { const d = D(); d.bug_comments = d.bug_comments || []; const r = { id: uid(), bug_id: id, user_id: ME, text, pseudo, from_admin: !!fromAdmin, img: img || null, created_at: new Date().toISOString() }; d.bug_comments.push(r)
      const b = d.bug_reports.find(x => x.id === id); if (b && !fromAdmin) b.status = 'new'; commit(); return wait(r) },
    async triage() { return { analysis: '' } },
    isAdmin: async () => true,
    apiConfig: async () => ({ off: false, n: 0, last: null }),
    setApiOff: async () => null,

  },
}
