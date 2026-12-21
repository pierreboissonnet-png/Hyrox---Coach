// @ts-nocheck
// FICHIER GÉNÉRÉ par outils/build-watch-live.mjs à partir de main.ts et de src/lib : ne pas modifier à la main.
// À coller dans Supabase › Edge Functions › watch-live (Verify JWT désactivé).

// supabase/functions/watch-live/main.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/lib/hyrox.js
var STATIONS = [
  { id: "ski", label: "SkiErg", sub: "1000 m", u: "m", tot: 1e3 },
  { id: "push", label: "Sled Push", sub: "50 m", u: "m", tot: 50 },
  { id: "pull", label: "Sled Pull", sub: "50 m", u: "m", tot: 50 },
  { id: "burp", label: "Burpees Broad Jump", sub: "80 m", u: "m", tot: 80 },
  { id: "row", label: "Rameur", sub: "1000 m", u: "m", tot: 1e3 },
  { id: "farm", label: "Farmers Carry", sub: "200 m", u: "m", tot: 200 },
  { id: "lunge", label: "Fentes sandbag", sub: "100 m", u: "m", tot: 100 },
  { id: "wb", label: "Wall Balls", sub: "100 reps", u: " reps", tot: 100 }
];
var STATION = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
var SEGS = [];
STATIONS.forEach((st, k) => {
  SEGS.push({ id: "r" + (k + 1), type: "run", label: "Course " + (k + 1), short: "C" + (k + 1), k });
  SEGS.push({ id: "ri" + (k + 1), type: "rox", dir: "in", label: "Rox \u2192 " + st.label, short: "", k });
  SEGS.push({ id: st.id, type: "st", label: st.label, sub: st.sub, short: st.label.split(" ")[0], k });
  if (k < 7) SEGS.push({ id: "ro" + (k + 1), type: "rox", dir: "out", label: "Rox \u2192 Course " + (k + 2), short: "", k });
});
var N = SEGS.length;
function defaultObjectives(runSec = 330) {
  const o = { ski: 240, push: 180, pull: 240, burp: 270, row: 210, farm: 90, lunge: 240, wb: 270 };
  for (let k = 1; k <= 8; k++) {
    o["r" + k] = runSec;
    o["ri" + k] = 30;
    if (k < 8) o["ro" + k] = 20;
  }
  return o;
}
var T = (rows) => rows.map(([a, b, w, n]) => ({ a, b, w, n: n || "" }));
function defaultStrategy() {
  return {
    ski: { u: "s", tot: 240, trans: 4, t: T([[0, 30, "A", "1:50/500"], [30, 60, "B", "1:45/500"], [60, 90, "A", "1:50/500"], [90, 120, "B", "1:45/500"], [120, 150, "A", "1:50/500"], [150, 180, "B", "1:45/500"], [180, 210, "A", "1:50/500"], [210, 240, "B", "1:45/500"]]) },
    push: { u: "m", tot: 50, trans: 2, t: T([[0, 6, "A", "80%"], [6, 12, "B", "80%"], [12, 18, "A", "80%"], [18, 25, "B", "80%"], [25, 31, "A", "80%"], [31, 37, "B", "80%"], [37, 43, "A", "80%"], [43, 50, "B", "80%"]]) },
    pull: { u: "m", tot: 50, trans: 2, t: T([[0, 12, "A"], [12, 25, "B"], [25, 37, "A"], [37, 50, "B"]]) },
    burp: { u: "m", tot: 80, trans: 1, t: T([[0, 10, "A", "5 sauts"], [10, 20, "B", "4 sauts"], [20, 30, "A"], [30, 40, "B"], [40, 50, "A"], [50, 60, "B"], [60, 70, "A"], [70, 80, "B"]]) },
    row: { u: "m", tot: 1e3, trans: 6, t: T([[0, 250, "B"], [250, 500, "A"], [500, 750, "B"], [750, 1e3, "A"]]) },
    farm: { u: "m", tot: 200, trans: 3, t: T([[0, 100, "A"], [100, 200, "B"]]) },
    lunge: { u: "m", tot: 100, trans: 1, t: T([[0, 25, "A"], [25, 50, "B"], [50, 75, "A"], [75, 100, "B"]]) },
    wb: { u: " reps", tot: 100, trans: 2, t: T([[0, 10, "A"], [10, 20, "B"], [20, 30, "A"], [30, 40, "B"], [40, 50, "A"], [50, 60, "B"], [60, 70, "A"], [70, 80, "B"], [80, 90, "A"], [90, 100, "B"]]) }
  };
}
function defaultPlan() {
  return { obj: defaultObjectives(), runKm: 1, strat: defaultStrategy() };
}
function normPlan(p) {
  const d = defaultPlan();
  p = p || {};
  return { obj: { ...d.obj, ...p.obj || {} }, runKm: +p.runKm || d.runKm, strat: { ...d.strat, ...p.strat || {} }, laps: normLaps(p.laps) };
}
function normLaps(l) {
  const o = {};
  Object.entries(l || {}).forEach(([k, v]) => {
    if (/^r[1-8]$/.test(k) && Array.isArray(v)) {
      const L = v.map(Number).filter((x) => x > 0);
      if (L.length >= 2) o[k] = L;
    }
  });
  return o;
}
function lapTargets(plan, id) {
  const L = (plan.laps || {})[id];
  if (!L || L.length < 2) return null;
  const tot = L.reduce((a, b) => a + b, 0), T2 = +plan.obj[id] || 0;
  return L.map((m) => T2 * m / tot);
}
function planRelays(plan, id) {
  const st = plan.strat[id];
  if (!st) return [];
  const out = [];
  [...st.t].sort((x, y) => x.a - y.a).forEach(({ a, b, w, n, dur }) => {
    const last = out[out.length - 1];
    if (last && last.w === w) {
      last.b = b;
      if (dur != null && last.dur != null) last.dur += +dur;
      else last.dur = null;
      if (n && !last.notes.includes(n)) last.notes.push(n);
    } else out.push({ a, b, w, notes: n ? [n] : [], dur: dur != null ? +dur : null });
  });
  out.forEach((r) => {
    r.frac = (r.b - r.a) / (st.tot || 1);
    r.label = fmtU(r.a, st.u) + "\u2013" + fmtU(r.b, st.u);
  });
  return out;
}
var changeObjective = (plan, id) => Math.max(0, planRelays(plan, id).length - 1) * ((plan.strat[id] || {}).trans || 0);
var workObjective = (plan, id) => (plan.strat[id] || {}).u === "s" ? plan.strat[id].tot || 0 : Math.max(0, (plan.obj[id] || 0) - changeObjective(plan, id));
function relayObjective(plan, id, k, w) {
  const p = planRelays(plan, id)[k];
  return p && p.w === w ? p.dur != null ? p.dur : workObjective(plan, id) * p.frac : null;
}
function fmt(sec, tenths) {
  if (sec == null || !isFinite(sec)) return "\u2014";
  const neg = sec < 0;
  sec = Math.abs(sec);
  sec = tenths ? Math.floor(sec * 10) / 10 : Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec - h * 3600 - m * 60;
  const ss = tenths ? s.toFixed(1).padStart(4, "0") : String(Math.round(s)).padStart(2, "0");
  return (neg ? "\u2212" : "") + (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + ss;
}
var fmtU = (v, u) => u === "s" ? fmt(v) : v + (u === "m" ? "m" : u);

// src/lib/session.js
function emptyData(runKm = 1) {
  const relays = {};
  SEGS.forEach((g) => {
    if (g.type === "st") relays[g.id] = [];
  });
  return { startedAt: null, cp: Array(N).fill(null), relays, runs: {}, units: {}, runKm, note: "" };
}
function normData(d) {
  const e = emptyData(d && d.runKm);
  d = d || {};
  const cp = Array.from({ length: N }, (_, i) => d.cp && d.cp[i] != null ? d.cp[i] : null);
  const relays = { ...e.relays };
  Object.keys(relays).forEach((k) => {
    relays[k] = ((d.relays || {})[k] || []).map((r) => ({ ...r }));
  });
  return { ...e, ...d, cp, relays, runs: { ...d.runs || {} }, units: { ...d.units || {} } };
}
var nextIdx = (d) => d.cp.findIndex((v) => v == null);
var segStart = (d, i) => i === 0 ? 0 : d.cp[i - 1];
var unitOf = (d, plan, id) => d.units && d.units[id] || (plan.strat[id] || {}).u || STATION[id].u;
function totOf(d, plan, id, u) {
  const st = plan.strat[id] || {};
  if (u === st.u) return st.tot;
  if (u === "s") return workObjective(plan, id);
  const nat = STATION[id];
  return nat && nat.u === u ? nat.tot : null;
}
function relObj(d, plan, id, k, r) {
  if (r && r.a != null && r.b != null) {
    const tot = totOf(d, plan, id, unitOf(d, plan, id));
    return tot ? workObjective(plan, id) * (r.b - r.a) / tot : null;
  }
  const p = planRelays(plan, id)[k];
  return p && r && p.w === r.w ? workObjective(plan, id) * p.frac : null;
}
var clone = (d) => JSON.parse(JSON.stringify(d));
function planned(plan, id, k, w) {
  const p = planRelays(plan, id)[k];
  return p && p.w === w ? { a: p.a, b: p.b } : { a: null, b: null };
}
var actions = {
  start(d, now) {
    d = clone(d);
    d.startedAt = now;
    return d;
  },
  endSegment(d, t) {
    d = clone(d);
    const i = nextIdx(d);
    if (i >= 0) d.cp[i] = t;
    return d;
  },
  roxStart(d, t, w, plan) {
    d = clone(d);
    const i = nextIdx(d);
    if (i < 0 || SEGS[i].type !== "rox") return d;
    d.cp[i] = t;
    const id = SEGS[i + 1].id;
    d.relays[id].push({ w, s: t, e: null, ...planned(plan, id, d.relays[id].length, w) });
    return d;
  },
  startRelay(d, t, w, plan) {
    d = clone(d);
    const id = SEGS[nextIdx(d)].id;
    d.relays[id].push({ w, s: t, e: null, ...planned(plan, id, d.relays[id].length, w) });
    return d;
  },
  swapRelay(d, t, w, plan) {
    d = clone(d);
    const id = SEGS[nextIdx(d)].id, rs = d.relays[id], l = rs[rs.length - 1];
    if (l && l.e == null) l.e = t;
    rs.push({ w, s: t, e: null, ...planned(plan, id, rs.length, w) });
    return d;
  },
  // Tour de piste bouclé pendant une course (le dernier tour se termine par « Fin course »)
  lap(d, t) {
    d = clone(d);
    const i = nextIdx(d);
    if (i < 0 || SEGS[i].type !== "run") return d;
    const id = SEGS[i].id;
    d.laps = { ...d.laps || {} };
    d.laps[id] = [...d.laps[id] || [], t];
    return d;
  },
  stopRelay(d, t) {
    d = clone(d);
    const id = SEGS[nextIdx(d)].id, rs = d.relays[id], l = rs[rs.length - 1];
    if (l && l.e == null) l.e = t;
    return d;
  },
  exitStation(d, t) {
    d = clone(d);
    const i = nextIdx(d), id = SEGS[i].id, rs = d.relays[id], l = rs[rs.length - 1];
    if (l && l.e == null) l.e = t;
    d.cp[i] = t;
    return d;
  },
  reset(d) {
    const e = emptyData(d.runKm);
    return { ...e, runs: d.runs, units: d.units, note: d.note };
  }
};
var hasB = (s) => !!(s && s.athletes && (s.athletes.B || s.names && s.names.B));
var isRelay4 = (s) => !!(s && (s.data && s.data.relay4 || s.athletes && s.athletes.C));
var RELAY_SLOTS = ["A", "B", "C", "D"];
var relayOwner = (k) => RELAY_SLOTS[Math.min(3, Math.max(0, k >> 1))];
var isDuoSession = (s) => hasB(s) && !isRelay4(s);

// src/lib/custom.js
var X = (id, label, cat, m, o = {}) => ({ id, label, cat, m, ...o });
var EXERCISES = [
  X("run", "Course", "run", ["meters", "time"], { z: ["genou", "cheville", "mollet", "hanche", "ischio"] }),
  X("ski", "SkiErg", "hyrox", ["meters", "time", "cal"], { st: "ski", z: ["epaule", "dos"] }),
  X("push", "Sled Push", "hyrox", ["meters", "load", "time"], { st: "push", z: ["genou", "mollet", "epaule"] }),
  X("pull", "Sled Pull", "hyrox", ["meters", "load", "time"], { st: "pull", z: ["dos", "epaule", "coude"] }),
  X("burp", "Burpees Broad Jump", "hyrox", ["meters", "time"], { st: "burp", z: ["genou", "poignet", "epaule", "cheville"] }),
  X("row", "Rameur", "hyrox", ["meters", "time", "cal"], { st: "row", z: ["dos", "genou"] }),
  X("farm", "Farmers Carry", "hyrox", ["meters", "load", "time"], { st: "farm", z: ["poignet", "dos", "epaule"] }),
  X("lunge", "Fentes sandbag", "hyrox", ["meters", "load", "time"], { st: "lunge", z: ["genou", "hanche"] }),
  X("wb", "Wall Balls", "hyrox", ["reps", "load", "time"], { st: "wb", z: ["genou", "epaule", "poignet"] }),
  X("bike", "V\xE9lo", "cardio", ["time", "meters"], { z: ["genou"] }),
  X("airbike", "Air bike / Assault bike", "cardio", ["cal", "time"], { met: 11, z: ["genou"] }),
  X("elliptical", "Elliptique", "cardio", ["time"], { met: 7 }),
  X("swim", "Natation", "cardio", ["meters", "time"], { met: 8, z: ["epaule"] }),
  X("stairs", "Stepper / escaliers", "cardio", ["time"], { met: 9, z: ["genou"] }),
  X("walk", "Marche rapide", "cardio", ["meters", "time"], { met: 4.5 }),
  X("rope", "Corde \xE0 sauter", "cardio", ["time", "reps"], { met: 11, z: ["mollet", "cheville"] }),
  X("squat", "Squat", "force", ["reps", "load"], { z: ["genou", "hanche", "dos"] }),
  X("frontsquat", "Front squat", "force", ["reps", "load"], { z: ["genou", "poignet", "dos"] }),
  X("deadlift", "Soulev\xE9 de terre", "force", ["reps", "load"], { z: ["dos", "ischio", "hanche"] }),
  X("rdl", "Soulev\xE9 de terre jambes tendues", "force", ["reps", "load"], { z: ["dos", "ischio"] }),
  X("bench", "D\xE9velopp\xE9 couch\xE9", "force", ["reps", "load"], { z: ["epaule", "coude", "poignet"] }),
  X("ohp", "D\xE9velopp\xE9 militaire", "force", ["reps", "load"], { z: ["epaule", "dos", "coude"] }),
  X("bentrow", "Rowing barre", "force", ["reps", "load"], { z: ["dos", "coude"] }),
  X("hipthrust", "Hip thrust", "force", ["reps", "load"], { z: ["hanche"] }),
  X("thruster", "Thruster", "force", ["reps", "load"], { z: ["epaule", "genou", "poignet"] }),
  X("clean", "\xC9paul\xE9 (power clean)", "force", ["reps", "load"], { z: ["poignet", "dos", "genou"] }),
  X("dbpress", "D\xE9velopp\xE9 halt\xE8res", "halt", ["reps", "load"], { z: ["epaule", "coude"] }),
  X("dbrow", "Rowing halt\xE8re", "halt", ["reps", "load"], { uni: true, z: ["dos", "coude"] }),
  X("lunges", "Fentes halt\xE8res", "halt", ["reps", "load"], { uni: true, z: ["genou", "hanche"] }),
  X("bulgarian", "Fentes bulgares", "halt", ["reps", "load"], { uni: true, z: ["genou", "hanche"] }),
  X("goblet", "Goblet squat", "halt", ["reps", "load"], { z: ["genou", "hanche"] }),
  X("stepup", "Step-up", "halt", ["reps", "load"], { uni: true, z: ["genou"] }),
  X("kbswing", "Kettlebell swing", "halt", ["reps", "load"], { z: ["dos", "ischio"] }),
  X("dbsnatch", "Arrach\xE9 halt\xE8re", "halt", ["reps", "load"], { uni: true, z: ["epaule", "dos"] }),
  X("sbclean", "Sandbag clean", "halt", ["reps", "load"], { z: ["dos", "poignet"] }),
  X("curl", "Curl biceps", "halt", ["reps", "load"], { z: ["coude"] }),
  X("pushpress", "Push press", "force", ["reps", "load"], { z: ["epaule", "poignet"] }),
  X("mbthrow", "Lancers de m\xE9decine-ball", "pdc", ["reps", "load"], { met: 7, z: ["epaule"] }),
  X("wallsit", "Chaise contre le mur", "core", ["time"], { met: 4, z: ["genou"] }),
  X("hang", "Suspension \xE0 la barre", "core", ["time"], { met: 3.5, z: ["epaule", "poignet"] }),
  X("sledrow", "Tirage corde / sled (bras)", "machine", ["meters", "load", "reps"], { met: 6, z: ["dos", "coude"] }),
  X("broadjump", "Sauts en longueur", "pdc", ["reps"], { z: ["genou", "cheville"] }),
  X("triceps", "Extension triceps", "halt", ["reps", "load"], { z: ["coude"] }),
  X("lateral", "\xC9l\xE9vations lat\xE9rales", "halt", ["reps", "load"], { z: ["epaule"] }),
  X("legpress", "Presse \xE0 cuisses", "machine", ["reps", "load"], { met: 4.5, z: ["genou"] }),
  X("latpull", "Tirage vertical", "machine", ["reps", "load"], { met: 4.5, z: ["epaule", "coude"] }),
  X("seatedrow", "Tirage horizontal", "machine", ["reps", "load"], { met: 4.5, z: ["dos"] }),
  X("legcurl", "Leg curl", "machine", ["reps", "load"], { met: 4, z: ["ischio"] }),
  X("legext", "Leg extension", "machine", ["reps", "load"], { met: 4, z: ["genou"] }),
  X("chestpress", "Chest press", "machine", ["reps", "load"], { met: 4, z: ["epaule"] }),
  X("calf", "Mollets (machine ou marche)", "machine", ["reps", "load"], { met: 4, z: ["mollet", "cheville"] }),
  X("pullup", "Tractions", "pdc", ["reps"], { z: ["epaule", "coude"] }),
  X("pushup", "Pompes", "pdc", ["reps"], { z: ["poignet", "epaule"] }),
  X("burpee", "Burpees", "pdc", ["reps", "time"], { met: 9, z: ["poignet", "genou", "epaule"] }),
  X("boxjump", "Box jumps", "pdc", ["reps"], { z: ["genou", "cheville", "mollet"] }),
  X("dips", "Dips", "pdc", ["reps"], { z: ["epaule", "coude"] }),
  X("airsquat", "Squat poids du corps", "pdc", ["reps"], { z: ["genou"] }),
  X("jumplunge", "Fentes saut\xE9es", "pdc", ["reps"], { uni: true, z: ["genou", "cheville"] }),
  X("mountain", "Mountain climbers", "pdc", ["reps", "time"], { z: ["poignet", "epaule"] }),
  X("invrow", "Rowing invers\xE9", "pdc", ["reps"], { z: ["coude"] }),
  X("t2b", "Toes to bar", "pdc", ["reps"], { z: ["epaule", "dos"] }),
  X("plank", "Gainage", "core", ["time"], { met: 4, z: ["epaule"] }),
  X("sideplank", "Gainage lat\xE9ral", "core", ["time"], { met: 4, uni: true, z: ["epaule"] }),
  X("hollow", "Hollow hold", "core", ["time"], { met: 4, z: ["dos"] }),
  X("deadbug", "Dead bug", "core", ["reps"], { met: 3.5 }),
  X("russian", "Russian twist", "core", ["reps", "load"], { met: 4, z: ["dos"] }),
  X("abwheel", "Roue abdominale", "core", ["reps"], { met: 4, z: ["dos", "epaule"] }),
  X("legraise", "Relev\xE9s de jambes", "core", ["reps"], { met: 4, z: ["dos"] }),
  X("pallof", "Pallof press", "core", ["reps", "load"], { met: 3.5, uni: true }),
  X("mobility", "Mobilit\xE9 / \xE9tirements", "mob", ["time"], { met: 2.5 }),
  X("foam", "Rouleau de massage", "mob", ["time"], { met: 2 }),
  X("yoga", "Yoga", "mob", ["time"], { met: 3 }),
  X("strength", "Renforcement (s\xE9ance libre)", "sport", ["time"], { met: 5 }),
  X("ruck", "Marche lest\xE9e (sac)", "sport", ["meters", "time"], { met: 7, z: ["dos", "genou", "cheville"] }),
  X("hike", "Randonn\xE9e", "sport", ["meters", "time"], { met: 6, z: ["genou", "cheville"] }),
  X("teamsport", "Sport collectif", "sport", ["time"], { met: 8, z: ["genou", "cheville"] }),
  X("racket", "Sport de raquette", "sport", ["time"], { met: 7.5, z: ["epaule", "coude", "genou"] }),
  X("climbing", "Escalade", "sport", ["time"], { met: 8, z: ["epaule", "coude", "poignet"] }),
  X("combat", "Sport de combat", "sport", ["time"], { met: 10 }),
  X("winter", "Ski / sports d\u2019hiver", "sport", ["time"], { met: 7, z: ["genou"] }),
  X("other", "Autre activit\xE9", "sport", ["time"], { met: 6 }),
  X("free", "Exercice libre", "libre", ["time", "reps"]),
  X("amrap", "AMRAP", "fmt", ["rounds", "reps"])
];
var EX = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
var isCustom = (s) => !!(s && s.data && s.data.format === "custom");
var exLabel = (b) => b.ex === "free" && b.name ? b.name : (EX[b.ex] || {}).label || b.name || "Exercice";
function stepLabel(x) {
  const base = exLabel(x);
  if (x.of <= 1) return base;
  if (x.grp && x.grp.fmt === "emom") return `${base} \xB7 min ${x.set}/${x.of}`;
  if (x.grp) return `${base} \xB7 tour ${x.set}/${x.of}`;
  return `${base} \xB7 s\xE9rie ${x.set}/${x.of}`;
}

// src/lib/live.js
var other = (w) => w === "A" ? "B" : "A";
function hyroxView(s, d, plan, who, duo, actions2) {
  const R4 = isRelay4(s);
  if (R4) duo = false;
  const names = R4 ? { A: who("A") || "A", B: who("B") || "B", C: who("C") || "C", D: who("D") || "D" } : { A: who("A") || "A", B: duo ? who("B") || "B" : null };
  const base = { v: 1, names, t0: d.startedAt || null };
  const run = {};
  const btn = (id, label, tone, sub, fn) => {
    run[id] = fn;
    return { id, label, tone, sub: sub || null };
  };
  if (d.startedAt == null) return { view: { ...base, k: "start", title: "Pr\xEAt", sub: "Simulation Hyrox", btn: [btn("start", "D\xE9part", "green", null, (x, t, abs) => actions2.start(x, abs))] }, run };
  const i = nextIdx(d);
  if (i < 0) return { view: { ...base, k: "done", title: "Termin\xE9", sub: null, done: true, end: d.startedAt + d.cp[d.cp.length - 1], btn: [] }, run };
  const g = SEGS[i], st = g.type === "st" ? g : g.type === "rox" && g.dir === "in" ? SEGS[i + 1] : null;
  const rels = st ? d.relays[st.id] || [] : [];
  const open = rels.length && rels[rels.length - 1].e == null ? rels[rels.length - 1] : null;
  const pr = st ? planRelays(plan, st.id) : [];
  const nextPlanned = pr[rels.length] || null;
  const nm = (w) => names[w] || w;
  const LT = g.type === "run" ? lapTargets(plan, g.id) : null;
  const lapsT = LT ? (d.laps || {})[g.id] || [] : [];
  const lapN = LT ? Math.min(lapsT.length, LT.length - 1) : 0;
  const lapStart = LT && lapN > 0 ? lapsT[lapN - 1] : null;
  const k = i + ":" + rels.length + ":" + (open ? 1 : 0) + (LT ? ":" + lapN : "");
  const B = [];
  if (g.type === "run" && LT && lapN < LT.length - 1) {
    B.push(btn("lap", "Tour " + (lapN + 1) + "/" + LT.length, "plain", "objectif " + fmt(LT[lapN]), null));
    B.push(btn("end", "Fin course " + (g.k + 1), "plain", "\u2192 Rox", null));
  } else if (g.type === "run") B.push(btn("end", "Fin course " + (g.k + 1), "plain", "\u2192 Rox", (x) => actions2.endSegment(x, null)));
  else if (g.type === "rox" && g.dir === "out") B.push(btn("end", "D\xE9part course " + (g.k + 2), "plain", "fin du Rox", null));
  else if (g.type === "rox" && !duo) B.push(btn("end", "D\xE9but " + STATION[st.id].label, "plain", null, null));
  else if (g.type === "rox") {
    const f = pr[0] && pr[0].w || "A";
    [f, other(f)].forEach((w) => B.push(btn("rox:" + w, "D\xE9part " + nm(w), w, w === f ? "pr\xE9vu" : "hors plan", null)));
  } else if (!duo) B.push(btn("end", "Fin " + STATION[st.id].label, "red", "\u2192 Rox", null));
  else if (open) {
    const w2 = other(open.w);
    const last = pr.length > 0 && rels.length >= pr.length;
    const swapB = btn("swap:" + w2, "Relais \u2192 " + nm(w2), w2, nextPlanned ? nextPlanned.w === w2 ? "pr\xE9vu " + nextPlanned.label : "hors plan" : "au-del\xE0 du plan", null);
    const exitB = btn("exit", last ? "Fin " + STATION[st.id].label : "Sortie atelier", "red", last ? "dernier relais du plan" : null, null);
    if (last) B.push(exitB, swapB);
    else B.push(swapB, exitB);
    B.push(btn("stop", "Pause relais", "plain", null, null));
  } else {
    const f = nextPlanned && nextPlanned.w || "A";
    [f, other(f)].forEach((w) => B.push(btn("rel:" + w, "D\xE9part " + nm(w), w, w === f && nextPlanned ? nextPlanned.label : null, null)));
    B.push(btn("exit", "Sortie atelier", "red", null, null));
  }
  for (const id of Object.keys(run)) {
    const [a, w] = id.split(":");
    run[id] = a === "lap" ? (x, t) => actions2.lap(x, t) : a === "end" ? (x, t) => actions2.endSegment(x, t) : a === "rox" ? (x, t) => actions2.roxStart(x, t, w, plan) : a === "rel" ? (x, t) => actions2.startRelay(x, t, w, plan) : a === "swap" ? (x, t) => actions2.swapRelay(x, t, w, plan) : a === "exit" ? (x, t) => actions2.exitStation(x, t) : a === "stop" ? (x, t) => actions2.stopRelay(x, t) : run[id];
  }
  const u = st ? (plan.strat[st.id] || {}).u : null;
  const cur = open ? pr[rels.length - 1] : null;
  const note = cur && cur.w === open.w && cur.notes && cur.notes.length ? cur.notes.join(", ") : null;
  const relInfo = open ? { w: open.w, s: d.startedAt + open.s, T: relObj(d, plan, st.id, rels.length - 1, open) || null, amt: [open.a != null ? fmtU(open.a, u) + " \u2192 " + fmtU(open.b, u) : null, note].filter(Boolean).join(" \xB7 ") || null } : null;
  const nx = open ? pr[rels.length] : null;
  const since = relInfo ? relInfo.s : d.startedAt + (lapStart != null ? lapStart : segStart(d, i));
  const cum = (j) => SEGS.slice(0, j).reduce((a, x) => a + (+plan.obj[x.id] || 0), 0);
  let pass = cum(i + 1) || null, gap = i > 0 && cum(i) ? Math.round(segStart(d, i) / 1e3 - cum(i)) : null;
  if (LT) {
    const lapCum = (n) => cum(i) + LT.slice(0, n).reduce((a, b) => a + b, 0);
    pass = Math.round(lapCum(lapN + 1)) || null;
    if (lapN > 0) gap = Math.round(lapStart / 1e3 - lapCum(lapN));
  }
  const tot = cum(SEGS.length) || null;
  const proj = tot && gap != null ? Math.round(tot + gap) : tot && i === 0 ? tot : null;
  const onW = R4 ? relayOwner(g.k) : null, nextG = SEGS[i + 1], nextW = R4 && nextG ? relayOwner(nextG.k) : null;
  const r4next = R4 && nextG ? "Ensuite : " + nextG.label + (nextW !== onW ? " \xB7 relais \u2192 " + nm(nextW) : "") : null;
  return { view: {
    ...base,
    k,
    since,
    proj,
    tot,
    title: g.label + (LT ? " \xB7 tour " + (lapN + 1) + "/" + LT.length : "") + (R4 ? " \xB7 " + nm(onW) : ""),
    on: onW,
    sub: [g.sub, st && duo && pr.length ? "relais " + Math.min(rels.length + (open ? 0 : 1), Math.max(pr.length, rels.length + 1)) + "/" + pr.length : null].filter(Boolean).join(" \xB7 ") || null,
    seg0: d.startedAt + (lapStart != null ? lapStart : segStart(d, i)),
    segT: LT ? Math.round(LT[lapN]) : plan.obj[g.id] || null,
    rel: relInfo,
    pass,
    gap,
    ph: g.type,
    next: LT && lapN < LT.length - 1 ? "Ensuite : tour " + (lapN + 2) + "/" + LT.length : r4next ? r4next : nx ? "Ensuite : " + nm(nx.w) + " " + nx.label + (nx.notes && nx.notes.length ? " \xB7 " + nx.notes.join(", ") : "") : SEGS[i + 1] ? "Ensuite : " + SEGS[i + 1].label : null,
    btn: B
  }, run };
}
function customView(s, who, { stepLabel: stepLabel2, exLabel: exLabel2, relaysOf, team }) {
  const d = s.data, steps = d.steps || [], duo = !!(s.athletes && s.athletes.B);
  const names = { A: who("A") || "A", B: duo ? who("B") || "B" : null };
  const base = { v: 1, names, t0: d.startedAt || null };
  const run = {};
  const btn = (id, label, tone, sub, fn) => {
    run[id] = fn;
    return { id, label, tone, sub: sub || null };
  };
  if (d.startedAt == null) return { view: { ...base, k: "start", title: "Pr\xEAt", sub: steps.length + " \xE9tape(s)", btn: [btn("start", "D\xE9part", "green", null, (x, t, abs) => ({ ...x, startedAt: abs }))] }, run };
  const cur = steps.findIndex((x) => x.e == null);
  if (cur < 0) return { view: { ...base, k: "done", title: "Termin\xE9", done: true, end: d.startedAt + Math.max(0, ...steps.map((x) => x.e || 0)), btn: [] }, run };
  const st = steps[cur], prev = cur > 0 ? steps[cur - 1] : null;
  const relayable = duo && st.w === "AB" && !st.auto && !st.window && !st.hold;
  const open = st.relays && st.relays.length && st.relays[st.relays.length - 1].e == null ? st.relays[st.relays.length - 1] : null;
  const plan = relaysOf(st.ex);
  const k = cur + ":" + (st.s == null ? "s" : "e") + ":" + (st.relays || []).length;
  const B = [];
  const set = (f) => (x, t) => {
    x = JSON.parse(JSON.stringify(x));
    f(x.steps[cur], t);
    return x;
  };
  let rest = null;
  if (st.s == null) {
    if (prev && prev.e != null && (prev.window || prev.rest)) rest = prev.window ? d.startedAt + prev.s + prev.window * 1e3 : d.startedAt + prev.e + prev.rest * 1e3;
    if (relayable) {
      const f = (plan[0] || {}).w || "A";
      [f, other(f)].forEach((w) => B.push(btn("go:" + w, "D\xE9part " + names[w], w, null, set((x, t) => {
        x.s = t;
        x.relays = [{ w, s: t, e: null }];
      }))));
    } else B.push(btn("go", "D\xE9marrer", "green", exLabel2(st), set((x, t) => {
      x.s = t;
    })));
  } else if (open) {
    const w2 = other(open.w), n = st.relays.length, nx = plan[n];
    B.push(btn("swap:" + w2, "Relais \u2192 " + names[w2], w2, nx ? nx.w === w2 ? "pr\xE9vu " + nx.label : "hors plan" : null, set((x, t) => {
      const rs = x.relays;
      rs[rs.length - 1].e = t;
      rs.push({ w: w2, s: t, e: null });
    })));
    B.push(btn("fin", "Termin\xE9", "red", null, set((x, t) => {
      const rs = x.relays;
      rs[rs.length - 1].e = t;
      x.e = t;
    })));
  } else if (!(st.auto && st.target && st.target.time)) B.push(btn("fin", "Termin\xE9", "red", null, set((x, t) => {
    x.e = t;
  })));
  const T2 = open && team && STATION[st.ex] ? relayObjective(team, st.ex, st.relays.length - 1, open.w) : null;
  const since = open ? d.startedAt + open.s : st.s != null ? d.startedAt + st.s : prev && prev.e != null ? d.startedAt + prev.e : d.startedAt;
  return { view: {
    ...base,
    k,
    since,
    title: stepLabel2(st),
    sub: (duo ? (st.w === "AB" ? "Les deux" : names[st.w]) + " \xB7 " : "") + "\xE9tape " + (cur + 1) + "/" + steps.length,
    seg0: st.s != null ? d.startedAt + st.s : null,
    segT: st.target && st.target.time || null,
    countdown: !!(st.auto && st.target && st.target.time),
    rel: open ? { w: open.w, s: d.startedAt + open.s, T: T2 || null } : null,
    rest,
    ph: st.s == null ? rest ? "rest" : "trans" : st.ex === "run" ? "run" : "st",
    next: steps[cur + 1] ? "Ensuite : " + stepLabel2(steps[cur + 1]) : null,
    btn: B
  }, run };
}
function applyTap(cur, d, action, atMs, by) {
  let [k, id] = String(action).split("|");
  if (!cur) return null;
  if (id === "next") id = cur.view.btn && cur.view.btn[0] ? cur.view.btn[0].id : null;
  const log = Array.isArray(d.tapLog) ? d.tapLog : [];
  const done = (nd) => {
    if (!nd) return null;
    const entry = { k: cur.view.k, id, at: atMs, since: cur.view.since || d.startedAt || atMs, by: by || null, title: cur.view.title || "" };
    return { ...nd, tapLog: [...Array.isArray(nd.tapLog) ? nd.tapLog : log, entry].slice(-80) };
  };
  const conflict = (L, label) => ({ ...d, conflicts: [...d.conflicts || [], { k: L.k, label: label || L.title || "", a: { by: L.by, at: L.at }, b: { by, at: atMs }, since: L.since }] });
  const near = (L) => {
    const dur = Math.max(0, Math.max(L.at, atMs) - L.since);
    return Math.abs(atMs - L.at) <= Math.max(3e3, 0.1 * dur);
  };
  if (k === cur.view.k && id && cur.run[id]) return done(cur.run[id](d, d.startedAt != null ? Math.max(0, atMs - d.startedAt) : 0, atMs));
  if (by) {
    const L = [...log].reverse().find((e) => e.k === k && e.by && e.by !== by);
    if (L) return near(L) ? null : (d.conflicts || []).some((c) => c.k === L.k && c.b.by === by) ? null : conflict(L);
  }
  if (id && cur.run[id] && cur.view.since && atMs >= cur.view.since + 2e3) return done(cur.run[id](d, d.startedAt != null ? Math.max(0, atMs - d.startedAt) : 0, atMs));
  if (by && atMs < (cur.view.since || 0)) {
    const C = log.filter((e) => e.by && e.by !== by);
    if (!C.length) return null;
    const L = C.reduce((p, q) => Math.abs(q.at - atMs) < Math.abs(p.at - atMs) ? q : p);
    if (near(L)) return null;
    const dur = Math.max(1, L.at - L.since);
    if (Math.abs(atMs - L.at) > 0.5 * dur || (d.conflicts || []).some((c) => c.k === L.k && c.b.by === by)) return null;
    return conflict(L);
  }
  return null;
}

// src/lib/serverlive.js
function buildLive(s, teamPlan, who) {
  const tp = teamPlan ? normPlan(teamPlan) : null;
  if (isCustom(s)) return customView(s, who, { stepLabel, exLabel, relaysOf: (ex) => tp && STATION[ex] ? planRelays(tp, ex) : [], team: tp });
  return hyroxView(s, normData(s.data), normPlan(s.plan || teamPlan || null), who, isDuoSession(s), actions);
}
function applyTaps(s, teamPlan, who, taps) {
  let cur = { ...s, data: isCustom(s) ? s.data : normData(s.data) }, changed = false;
  for (const t of [...taps].sort((a, b) => a.at_ms - b.at_ms)) {
    const v = buildLive(cur, teamPlan, who);
    const nd = applyTap(v, cur.data, t.action, Number(t.at_ms), t.user_id || null);
    if (nd) {
      cur = { ...cur, data: nd };
      changed = true;
    }
  }
  return changed ? cur.data : null;
}

// supabase/functions/watch-live/main.ts
var cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sync-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
async function sha(s) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function zonesOf(p) {
  const z = p && p.hr_zones;
  if (z && z.length === 5 && z[1] > 0) return z;
  const m = p && p.hr_max || (p && p.birth_year ? Math.round(208 - 0.7 * ((/* @__PURE__ */ new Date()).getFullYear() - p.birth_year)) : 190);
  return [0, Math.round(m * 0.69), Math.round(m * 0.76), Math.round(m * 0.83), Math.round(m * 0.9)];
}
var zoneOf = (z, v) => {
  let k = 1;
  for (let i = 1; i < 5; i++) if (v >= z[i]) k = i + 1;
  return k;
};
var slotOf = (s, uid) => s.athletes && ["A", "B", "C", "D"].find((w) => s.athletes[w] === uid) || null;
function finished(d) {
  if (!d) return false;
  if (d.format === "custom") return d.startedAt != null && (d.steps || []).length > 0 && (d.steps || []).every((x) => x.e != null);
  return Array.isArray(d.cp) && d.cp.length > 0 && d.cp[d.cp.length - 1] != null;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST attendu" }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON invalide" }, 400);
  }
  if (body.op === "garmin-pair") return garminPair(body);
  const raw = String(req.headers.get("x-sync-token") || (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") || "").trim();
  if (!raw || raw.length < 20) return json({ error: "Jeton manquant" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: tok } = await db.from("health_tokens").select("id,user_id").eq("token_hash", await sha(raw)).maybeSingle();
  if (!tok) return json({ error: "Jeton inconnu ou r\xE9voqu\xE9" }, 401);
  const uid = tok.user_id;
  const { data: prof } = await db.from("profiles").select("display_name,consent_health,hr_zones,hr_max,birth_year").eq("id", uid).single();
  if (!prof || !prof.consent_health) return json({ error: "Activez \xAB Donn\xE9es de sant\xE9 \xBB dans l'app" }, 403);
  const zones = zonesOf(prof);
  const op = body.op || "tick";
  if (op === "sessions") {
    const from = new Date(Date.now() - 36 * 36e5).toISOString().slice(0, 10), to = new Date(Date.now() + 36 * 36e5).toISOString().slice(0, 10);
    const { data: list, error } = await db.from("sessions").select("id,name,kind,session_date,data,athletes,owner,updated_at").or(`owner.eq.${uid},athletes->>A.eq.${uid},athletes->>B.eq.${uid},athletes->>C.eq.${uid},athletes->>D.eq.${uid}`).gte("session_date", from).lte("session_date", to).order("updated_at", { ascending: false }).limit(20);
    if (error) return json({ error: error.message }, 500);
    const unfinished = (list || []).filter((s2) => !finished(s2.data));
    const { data: views } = unfinished.length ? await db.from("live_view").select("session_id,updated_at").in("session_id", unfinished.map((s2) => s2.id)) : { data: [] };
    const recent = new Set((views || []).filter((v2) => Date.now() - Date.parse(v2.updated_at) < 15 * 6e4).map((v2) => v2.session_id));
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today || "")) ? String(body.today) : (/* @__PURE__ */ new Date()).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    const startedAt = (s2) => s2.data && s2.data.startedAt != null ? Number(s2.data.startedAt) : null;
    const open = unfinished.filter((s2) => recent.has(s2.id) || (startedAt(s2) != null ? Date.now() - startedAt(s2) < 6 * 36e5 : s2.session_date === today));
    const rank = (s2) => recent.has(s2.id) ? 0 : startedAt(s2) != null ? 1 : 2;
    const { data: tn } = await db.from("profiles").select("coach_tone").eq("id", uid).maybeSingle();
    return json({ me: prof.display_name, zones, tone: tn && tn.coach_tone || "classique", sessions: open.sort((a, b) => rank(a) - rank(b)).map((s2) => ({ id: s2.id, name: s2.name, date: s2.session_date, started: startedAt(s2) != null, live: recent.has(s2.id), slot: slotOf(s2, uid) })) });
  }
  const sid = String(body.session_id || "");
  if (!/^[0-9a-f-]{36}$/.test(sid)) return json({ error: "S\xE9ance manquante" }, 400);
  if (op === "delete") {
    const { data: x } = await db.from("sessions").select("id,owner,team_id,athletes,data").eq("id", sid).maybeSingle();
    if (!x) return json({ ok: true });
    let allowed = x.owner === uid || !!slotOf(x, uid);
    if (!allowed && x.team_id) {
      const { data: m } = await db.from("team_members").select("user_id").eq("team_id", x.team_id).eq("user_id", uid).is("left_at", null).maybeSingle();
      allowed = !!m;
    }
    if (!allowed) return json({ error: "Suppression refus\xE9e" }, 403);
    if (finished(x.data)) return json({ error: "S\xE9ance termin\xE9e : \xE0 supprimer depuis l'app" }, 409);
    const { error } = await db.from("sessions").delete().eq("id", sid);
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }
  const { data: s } = await db.from("sessions").select("id,athletes,owner,timekeeper,startedAt:data->startedAt").eq("id", sid).maybeSingle();
  if (!s) return json({ error: "S\xE9ance introuvable" }, 404);
  if (!slotOf(s, uid) && s.owner !== uid && s.timekeeper !== uid) return json({ error: "Vous n'\xEAtes pas dans cette s\xE9ance" }, 403);
  if (op === "end") {
    await db.from("live_hr").delete().eq("session_id", sid).eq("user_id", uid);
    return json({ ok: true });
  }
  const bpm = Math.round(Number(body.bpm) || 0);
  const taps = Array.isArray(body.taps) ? body.taps.slice(0, 20) : [];
  for (const t of taps) if (t && t.at == null && Number(t.ago) >= 0) t.at = Date.now() - Number(t.ago);
  if (Array.isArray(body.hr_ago) && !body.hr) body.hr = body.hr_ago.filter((p) => Array.isArray(p)).map((p) => [Date.now() - Number(p[0]), Number(p[1])]);
  const rows = taps.filter((t) => t && typeof t.a === "string" && t.a.length < 80 && Number(t.at) > 16e11).map((t) => ({ session_id: sid, user_id: uid, action: t.a, at_ms: Math.round(Number(t.at)) }));
  const [, ins] = await Promise.all([
    bpm >= 30 && bpm <= 240 ? db.from("live_hr").upsert({ session_id: sid, user_id: uid, bpm, zone: zoneOf(zones, bpm), at: (/* @__PURE__ */ new Date()).toISOString() }) : null,
    rows.length ? db.from("live_taps").insert(rows).select("id,action,at_ms") : null
  ]);
  if (ins && ins.error) return json({ error: ins.error.message }, 500);
  let hrOk = null;
  const pts = Array.isArray(body.hr) ? body.hr.filter((p) => Array.isArray(p) && Number(p[0]) > 16e11 && Number(p[1]) >= 30 && Number(p[1]) <= 240) : [];
  const st = Number(s.startedAt) || null;
  if (pts.length && st && slotOf(s, uid)) {
    hrOk = Math.max(...pts.map((p) => Number(p[0])));
    const merge = (async () => {
      const { data: cur } = await db.from("hr_series").select("t,bpm,source").eq("session_id", sid).eq("user_id", uid).maybeSingle();
      const src = String(cur && cur.source || "");
      if (cur && !src.startsWith("Montre") && !src.startsWith("Sant\xE9 (auto)")) return;
      const m = /* @__PURE__ */ new Map();
      if (cur && src.startsWith("Montre")) cur.t.forEach((x, i) => m.set(x, cur.bpm[i]));
      for (const [ms, b] of pts) {
        const k = Math.round((Number(ms) - st) / 1e3);
        if (k >= -60 && k < 6 * 3600) m.set(k, Math.round(Number(b)));
      }
      const t = [...m.keys()].sort((a, b) => a - b);
      if (t.length) await db.from("hr_series").upsert({ session_id: sid, user_id: uid, t, bpm: t.map((k) => m.get(k)), source: "Montre (direct)", offset_s: 0, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
    })();
    const ER = globalThis.EdgeRuntime;
    if (ER && ER.waitUntil) ER.waitUntil(merge);
    else await merge;
  }
  const encP = encouragements(db, sid, slotOf(s, uid), body);
  const { data: lv0 } = await db.from("live_view").select("view,updated_at,by").eq("session_id", sid).maybeSingle();
  const pointer = !!(lv0 && lv0.by && Date.now() - Date.parse(lv0.updated_at) < 75e3);
  const mine = ins && ins.data || [];
  if (mine.length && pointer) {
    await new Promise((r) => setTimeout(r, 2500));
  }
  if (mine.length || !pointer) await autonomous(db, sid, uid, mine.map((t) => t.id), lv0, pointer);
  const wait = typeof body.wait === "string" ? body.wait : null;
  const t0 = Date.now();
  let v = null;
  for (; ; ) {
    const { data } = await db.from("live_view").select("view,updated_at").eq("session_id", sid).maybeSingle();
    v = data;
    if (!wait || v && v.view && v.view.k !== wait || Date.now() - t0 > 4e3) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const enc = await encP;
  const g = body.client === "garmin" && v && v.view ? garminRel(v.view) : void 0;
  return json({ g, enc, slot: slotOf(s, uid), zones, zone: bpm ? zoneOf(zones, bpm) : null, view: v ? v.view : null, view_at: v ? v.updated_at : null, taps: rows.length, hr_ok: hrOk, started_at: st, now: Date.now() });
});
function garminRel(v) {
  const now = Date.now(), ago = (x) => x ? Math.round((now - Number(x)) / 100) / 10 : null;
  return {
    t: v.done ? v.end && v.t0 ? Math.round((Number(v.end) - Number(v.t0)) / 100) / 10 : null : ago(v.t0),
    seg: ago(v.seg0),
    rel: v.rel ? ago(v.rel.s) : null,
    rest: v.rest ? Math.round((Number(v.rest) - now) / 100) / 10 : null
  };
}
async function garminPair(body) {
  const device = String(body.device || "");
  if (!/^[A-Za-z0-9]{12,64}$/.test(device)) return json({ error: "Montre inconnue" }, 400);
  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: row } = await db.from("garmin_pairs").select("code,token,created_at").eq("device", device).maybeSingle();
  if (row && row.token) {
    await db.from("garmin_pairs").delete().eq("device", device);
    return json({ token: row.token });
  }
  if (row && Date.now() - Date.parse(row.created_at) < 14 * 6e4) return json({ code: row.code });
  await db.from("garmin_pairs").delete().lt("created_at", new Date(Date.now() - 60 * 6e4).toISOString());
  for (let k = 0; k < 5; k++) {
    const code = String(1e5 + Math.floor(Math.random() * 9e5));
    const { error } = await db.from("garmin_pairs").upsert({ device, code, token: null, user_id: null, created_at: (/* @__PURE__ */ new Date()).toISOString() });
    if (!error) return json({ code });
  }
  return json({ error: "Code indisponible, r\xE9essayez" }, 500);
}
async function encouragements(db, sid, slot, body) {
  if (!slot) return [];
  try {
    const seen = Array.isArray(body.enc_seen) ? body.enc_seen.map(Number).filter((x) => x > 0).slice(0, 50) : [];
    if (seen.length) await db.rpc("spectate_seen", { sid, ids: seen, slot });
    if (body.enc === false) return [];
    const { data: sp } = await db.from("spectate").select("opts,revoked").eq("session_id", sid).maybeSingle();
    if (!sp || sp.revoked || sp.opts && sp.opts.enc === false) return [];
    const { data: L } = await db.from("spectate_msgs").select("id,name,body,shown,created_at").eq("session_id", sid).eq("kind", "enc").eq("hidden", false).in("to_slot", [slot, "AB"]).gt("created_at", new Date(Date.now() - 5 * 6e4).toISOString()).order("id").limit(20);
    return (L || []).filter((m) => !(m.shown && m.shown[slot]) && !seen.includes(m.id)).slice(0, 10).map((m) => ({ id: m.id, name: m.name, body: m.body || "", at: Date.parse(m.created_at) }));
  } catch (_) {
    return [];
  }
}
async function autonomous(db, sid, uid, ids, lv0, pointer) {
  const { data: s } = await db.from("sessions").select("id,team_id,athletes,names,owner,plan,data").eq("id", sid).single();
  if (!s) return;
  let teamPlan = null;
  if (s.team_id) {
    const { data: t } = await db.from("teams").select("plan").eq("id", s.team_id).maybeSingle();
    teamPlan = t ? t.plan : null;
  }
  const ath = ["A", "B", "C", "D"].map((w) => s.athletes && s.athletes[w]).filter(Boolean);
  const { data: profs } = ath.length ? await db.from("profiles").select("id,display_name").in("id", ath) : { data: [] };
  const who = (w) => {
    const u = s.athletes && s.athletes[w];
    const p = (profs || []).find((x) => x.id === u);
    return p && p.display_name || s.names && s.names[w] || w;
  };
  let data = s.data;
  if (ids.length) {
    const { data: claimed } = await db.from("live_taps").update({ done_by: uid }).in("id", ids).is("done_by", null).select("id,action,at_ms,user_id");
    if (claimed && claimed.length) {
      const nd = applyTaps(s, teamPlan, who, claimed);
      if (nd) {
        data = nd;
        await db.from("sessions").update({ data: nd, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", sid);
      }
    }
  }
  if (pointer) return;
  const v = buildLive({ ...s, data }, teamPlan, who).view;
  if (!lv0 || JSON.stringify(lv0.view) !== JSON.stringify(v) || lv0.by) await db.from("live_view").upsert({ session_id: sid, view: v, by: null, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
}
