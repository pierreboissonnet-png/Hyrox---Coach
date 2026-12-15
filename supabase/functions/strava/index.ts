// @ts-nocheck
// FICHIER GÉNÉRÉ par outils/build-strava.mjs à partir de main.ts et de src/lib : ne pas modifier à la main.
// À coller dans Supabase › Edge Functions › strava (Verify JWT DÉSACTIVÉ : l’utilisateur est vérifié dans la fonction).

// supabase/functions/strava/main.ts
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
function fmt(sec, tenths) {
  if (sec == null || !isFinite(sec)) return "\u2014";
  const neg = sec < 0;
  sec = Math.abs(sec);
  sec = tenths ? Math.floor(sec * 10) / 10 : Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec - h * 3600 - m * 60;
  const ss = tenths ? s.toFixed(1).padStart(4, "0") : String(Math.round(s)).padStart(2, "0");
  return (neg ? "\u2212" : "") + (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + ss;
}

// src/lib/session.js
function emptyData(runKm2 = 1) {
  const relays = {};
  SEGS.forEach((g) => {
    if (g.type === "st") relays[g.id] = [];
  });
  return { startedAt: null, cp: Array(N).fill(null), relays, runs: {}, units: {}, runKm: runKm2, note: "" };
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
var segStart = (d, i) => i === 0 ? 0 : d.cp[i - 1];
function split(d, i) {
  const a = segStart(d, i), e = d.cp[i];
  return e == null || a == null ? null : (e - a) / 1e3;
}
var runKm = (d, id) => d.runs && d.runs[id] && +d.runs[id].km || d.runKm || 1;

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
var exLabel = (b) => b.ex === "free" && b.name ? b.name : (EX[b.ex] || {}).label || b.name || "Exercice";
function stepLabel(x) {
  const base = exLabel(x);
  if (x.of <= 1) return base;
  if (x.grp && x.grp.fmt === "emom") return `${base} \xB7 min ${x.set}/${x.of}`;
  if (x.grp) return `${base} \xB7 tour ${x.set}/${x.of}`;
  return `${base} \xB7 s\xE9rie ${x.set}/${x.of}`;
}

// src/lib/strava.js
var KIND = { course: "Course", simulation: "Simulation", entrainement: "Entra\xEEnement" };
var stravaTag = (kind) => kind === "course" ? "Race" : kind === "simulation" ? "Simulation" : "Training";
var iso = (ms) => new Date(Math.round(ms)).toISOString().replace(/\.\d{3}Z$/, "Z");
var esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function stravaLaps(s) {
  const d = s.data || {};
  if (d.format === "custom") {
    return (d.steps || []).filter((x) => x.s != null && x.e != null && x.e > x.s).map((x) => ({ label: stepLabel(x), s: x.s, e: x.e, km: x.ex === "run" && x.done && x.done.meters ? x.done.meters / 1e3 : 0 }));
  }
  const n = normData(d), out = [];
  SEGS.forEach((g, i) => {
    const t = split(n, i);
    if (t == null) return;
    const e = n.cp[i], st = e - t * 1e3;
    out.push({ label: g.type === "st" ? STATION[g.id].label : g.label, s: st, e, km: g.type === "run" ? runKm(n, g.id) : 0, type: g.type });
  });
  return out;
}
function buildTcx(s, hr) {
  const d = s.data || {}, t0 = Number(d.startedAt);
  const laps = stravaLaps(s);
  if (!t0 || !laps.length) return null;
  const H = [];
  if (hr && Array.isArray(hr.t)) {
    const off = Number(hr.offset_s) || 0;
    hr.t.forEach((x, k) => {
      const v = hr.bpm[k];
      if (v > 25 && v < 250) H.push([(x + off) * 1e3, v]);
    });
  }
  H.sort((a, b) => a[0] - b[0]);
  let hi = 0;
  const hrAt = (ms) => {
    while (hi + 1 < H.length && H[hi + 1][0] <= ms) hi++;
    const p = H[hi];
    return p && Math.abs(p[0] - ms) <= 15e3 ? Math.round(p[1]) : null;
  };
  let dist = 0;
  const lapXml = laps.map((L) => {
    const dur = (L.e - L.s) / 1e3, m = (L.km || 0) * 1e3;
    const pts = [];
    for (let x = L.s; x <= L.e; x += 5e3) pts.push(x);
    if (pts[pts.length - 1] !== L.e) pts.push(L.e);
    const startDist = dist;
    const tp = pts.map((x) => {
      const hrv = H.length ? hrAt(x) : null;
      const dd = startDist + (dur > 0 ? m * (x - L.s) / (L.e - L.s) : 0);
      return `<Trackpoint><Time>${iso(t0 + x)}</Time><DistanceMeters>${dd.toFixed(1)}</DistanceMeters>${hrv ? `<HeartRateBpm><Value>${hrv}</Value></HeartRateBpm>` : ""}</Trackpoint>`;
    }).join("");
    dist += m;
    const inLap = H.filter((p) => p[0] >= L.s && p[0] <= L.e).map((p) => p[1]);
    const avg = inLap.length ? Math.round(inLap.reduce((a, b) => a + b, 0) / inLap.length) : null, max = inLap.length ? Math.round(Math.max(...inLap)) : null;
    return `<Lap StartTime="${iso(t0 + L.s)}"><TotalTimeSeconds>${dur.toFixed(1)}</TotalTimeSeconds><DistanceMeters>${m.toFixed(1)}</DistanceMeters>` + (avg ? `<AverageHeartRateBpm><Value>${avg}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${max}</Value></MaximumHeartRateBpm>` : "") + `<Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Notes>${esc(L.label)}</Notes><Track>${tp}</Track></Lap>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Other"><Id>${iso(t0 + laps[0].s)}</Id>${lapXml}<Creator xsi:type="Device_t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Name>Hyrox Coach</Name></Creator></Activity></Activities></TrainingCenterDatabase>`;
}
function stravaText(s, plan, partner) {
  const laps = stravaLaps(s);
  const total = laps.length ? (laps[laps.length - 1].e - laps[0].s) / 1e3 : 0;
  const lines = [`Hyrox Coach \xB7 ${KIND[s.kind] || "S\xE9ance"}${partner ? " en duo avec " + partner : ""}`, `Temps total ${fmt(total)}`];
  if ((s.data || {}).format !== "custom") {
    const planTot = plan ? SEGS.reduce((a, g) => a + (+plan.obj[g.id] || 0), 0) : 0;
    if (planTot) {
      const diff = total - planTot;
      lines[1] += ` (plan ${fmt(planTot)}, ${diff > 0.5 ? "+" : diff < -0.5 ? "\u2212" : "\xB1"}${fmt(Math.abs(diff))})`;
    }
    const runs = laps.filter((x) => x.type === "run").map((x) => fmt((x.e - x.s) / 1e3));
    const st = laps.filter((x) => x.type === "st").map((x) => x.label + " " + fmt((x.e - x.s) / 1e3));
    const rox = laps.filter((x) => x.type === "rox").reduce((a, x) => a + (x.e - x.s) / 1e3, 0);
    if (runs.length) lines.push("Courses : " + runs.join(" \xB7 "));
    if (st.length) lines.push("Ateliers : " + st.join(" \xB7 "));
    if (rox) lines.push("Roxzone " + fmt(rox));
  } else {
    lines.push(laps.map((x) => x.label + " " + fmt((x.e - x.s) / 1e3)).slice(0, 12).join(" \xB7 "));
  }
  return { name: s.name || "Hyrox", description: lines.join("\n") };
}

// supabase/functions/strava/main.ts
var cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
var API = "https://www.strava.com/api/v3";
var sharedApp = () => {
  const id = Deno.env.get("STRAVA_CLIENT_ID") || "", secret = Deno.env.get("STRAVA_CLIENT_SECRET") || "";
  return id && secret ? { id, secret, own: false } : null;
};
async function tokenRequest(app, params) {
  const r = await fetch("https://www.strava.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error("Strava : " + (j.message || r.status));
    e.detail = j;
    throw e;
  }
  return j;
}
var limitMsg = (m) => /limit|exceed/i.test(m) ? "Cette application Strava a d\xE9j\xE0 atteint son nombre d\u2019athl\xE8tes : cr\xE9ez la v\xF4tre (Strava \u203A \xE9tape 1 ci-dessous), c\u2019est gratuit." : m;
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON invalide" }, 400);
  }
  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
  const op = body.op || "status";
  const ownApp = async (uid) => {
    const { data } = await db.from("strava_apps").select("client_id,client_secret").eq("user_id", uid).maybeSingle();
    return data ? { id: data.client_id, secret: data.client_secret, own: true } : null;
  };
  const appById = async (uid, cid) => {
    const o = await ownApp(uid), sh = sharedApp();
    if (!cid) return o || sh;
    return o && o.id === cid ? o : sh && sh.id === cid ? sh : null;
  };
  async function linkAccount(uid, app, code, scope) {
    const t = await tokenRequest(app, { code, grant_type: "authorization_code" });
    if (scope && !String(scope).includes("activity:write")) throw new Error("Sur Strava, laissez coch\xE9e l\u2019autorisation d\u2019envoyer des activit\xE9s");
    const a = t.athlete || {}, nm = [a.firstname, a.lastname].filter(Boolean).join(" ") || null;
    await db.from("strava_links").upsert({ user_id: uid, client_id: app.id, athlete_id: a.id || null, athlete_name: nm, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1e3).toISOString(), updated_at: (/* @__PURE__ */ new Date()).toISOString() });
    return nm;
  }
  if (op === "connect" && body.state) {
    const { data: p } = await db.from("strava_pending").select("*").eq("state", String(body.state)).maybeSingle();
    if (!p || Date.parse(p.created_at) < Date.now() - 30 * 6e4) return json({ error: "Lien de liaison expir\xE9 : recommencez depuis l\u2019app (Moi \u203A Strava)" }, 400);
    await db.from("strava_pending").delete().eq("state", p.state);
    const app = await appById(p.user_id, p.client_id);
    if (!app) return json({ error: "Application Strava introuvable : recommencez depuis l\u2019app" }, 400);
    try {
      return json({ ok: true, athlete_name: await linkAccount(p.user_id, app, String(body.code || ""), body.scope) });
    } catch (e) {
      return json({ error: limitMsg(e.message) }, 400);
    }
  }
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(jwt);
  const user = u && u.user;
  if (!user) return json({ error: "Connexion requise" }, 401);
  if (op === "setapp") {
    const id = String(body.client_id || "").trim(), secret = String(body.client_secret || "").trim().toLowerCase();
    if (!/^\d{3,12}$/.test(id)) return json({ error: "Client ID : uniquement des chiffres (ex. 123456)" }, 400);
    if (!/^[0-9a-f]{40}$/.test(secret)) return json({ error: "Client Secret : 40 caract\xE8res (chiffres et lettres a \xE0 f). Touchez \xAB Afficher \xBB sur Strava avant de copier." }, 400);
    try {
      await tokenRequest({ id, secret, own: true }, { code: "verification", grant_type: "authorization_code" });
    } catch (e) {
      if (/Application/i.test(JSON.stringify(e.detail || {}))) return json({ error: "Strava ne reconna\xEEt pas ce Client ID et ce secret : v\xE9rifiez-les" }, 400);
    }
    await db.from("strava_apps").upsert({ user_id: user.id, client_id: id, client_secret: secret, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
    return json({ ok: true });
  }
  const { data: lk } = await db.from("strava_links").select("*").eq("user_id", user.id).maybeSingle();
  const own = await ownApp(user.id), shared = sharedApp();
  if (op === "clearapp") {
    if (lk && own && (lk.client_id === own.id || !lk.client_id)) {
      try {
        await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { Authorization: "Bearer " + lk.access_token } });
      } catch (_) {
      }
      await db.from("strava_links").delete().eq("user_id", user.id);
    }
    await db.from("strava_apps").delete().eq("user_id", user.id);
    return json({ ok: true });
  }
  if (op === "begin" || op === "config") {
    const app = own || shared;
    if (!app) return json({ error: "Saisissez d\u2019abord votre application Strava (\xE9tape 1)", setup: true }, 400);
    const state = crypto.randomUUID().replace(/-/g, "");
    await db.from("strava_pending").delete().lt("created_at", new Date(Date.now() - 36e5).toISOString());
    await db.from("strava_pending").insert({ state, user_id: user.id, client_id: app.id });
    return json({ client_id: app.id, state });
  }
  if (op === "connect") {
    const app = own || shared;
    if (!app) return json({ error: "Application Strava manquante", setup: true }, 400);
    try {
      return json({ ok: true, athlete_name: await linkAccount(user.id, app, String(body.code || ""), body.scope) });
    } catch (e) {
      return json({ error: limitMsg(e.message) }, 400);
    }
  }
  if (op === "status") {
    const { data: ex } = await db.from("strava_exports").select("session_id,activity_id,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(200);
    return json({ connected: !!lk, athlete_name: lk ? lk.athlete_name : null, exports: ex || [], app: own ? "own" : shared ? "shared" : null, own_client_id: own ? own.id : null, linked_app: lk ? own && lk.client_id === own.id ? "own" : "shared" : null });
  }
  if (op === "disconnect") {
    if (lk) {
      try {
        await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { Authorization: "Bearer " + lk.access_token } });
      } catch (_) {
      }
    }
    await db.from("strava_links").delete().eq("user_id", user.id);
    return json({ ok: true });
  }
  if (op === "export") {
    const link = lk;
    if (!link) return json({ error: "Reliez d'abord votre compte Strava (Moi \u203A Strava)", connect: true }, 400);
    const sid = String(body.session_id || "");
    const { data: s } = await db.from("sessions").select("id,name,kind,team_id,athletes,names,plan,data").eq("id", sid).maybeSingle();
    if (!s) return json({ error: "S\xE9ance introuvable" }, 404);
    const slot = s.athletes && s.athletes.A === user.id ? "A" : s.athletes && s.athletes.B === user.id ? "B" : null;
    if (!slot) return json({ error: "Seuls les athl\xE8tes de la s\xE9ance peuvent l\u2019exporter" }, 403);
    const { data: done } = await db.from("strava_exports").select("activity_id").eq("session_id", sid).eq("user_id", user.id).maybeSingle();
    if (done && done.activity_id) return json({ ok: true, activity_id: done.activity_id, url: "https://www.strava.com/activities/" + done.activity_id, already: true });
    let access = link.access_token;
    if (Date.parse(link.expires_at) < Date.now() + 12e4) {
      try {
        const app = await appById(user.id, link.client_id || null);
        if (!app) throw new Error("app");
        const t = await tokenRequest(app, { grant_type: "refresh_token", refresh_token: link.refresh_token });
        access = t.access_token;
        await db.from("strava_links").update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1e3).toISOString(), updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("user_id", user.id);
      } catch (e) {
        return json({ error: "Liaison Strava expir\xE9e : reliez \xE0 nouveau votre compte", connect: true }, 400);
      }
    }
    let plan = s.plan;
    if (!plan && s.team_id) {
      const { data: t } = await db.from("teams").select("plan").eq("id", s.team_id).maybeSingle();
      plan = t ? t.plan : null;
    }
    const { data: hr } = await db.from("hr_series").select("t,bpm,offset_s").eq("session_id", sid).eq("user_id", user.id).maybeSingle();
    const other = slot === "A" ? "B" : "A";
    let partner = null;
    if (s.athletes && s.athletes[other]) {
      const { data: p } = await db.from("profiles").select("display_name").eq("id", s.athletes[other]).maybeSingle();
      partner = p && p.display_name || s.names && s.names[other] || null;
    } else if (s.names && s.names[other]) partner = s.names[other];
    const tcx = buildTcx(s, hr);
    if (!tcx) return json({ error: "S\xE9ance pas encore chronom\xE9tr\xE9e" }, 400);
    const { name, description } = stravaText(s, plan ? normPlan(plan) : null, partner);
    const tag = stravaTag(s.kind);
    async function upload(sportType) {
      const f = new FormData();
      f.append("file", new Blob([tcx], { type: "application/xml" }), "hyrox.tcx");
      f.append("data_type", "tcx");
      f.append("name", name);
      f.append("description", description + "\n#" + tag + " \xB7 export\xE9 par Hyrox Coach");
      f.append("sport_type", sportType);
      f.append("external_id", "hyrox-" + sid + "-" + slot);
      const r = await fetch(API + "/uploads", { method: "POST", headers: { Authorization: "Bearer " + access }, body: f });
      return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) };
    }
    const wanted = Deno.env.get("STRAVA_SPORT_TYPE") || "HybridRacing";
    let used = wanted;
    let up = await upload(wanted);
    if (!up.ok && /sport.?type/i.test(JSON.stringify(up.j))) {
      used = "Workout";
      up = await upload(used);
    }
    if (!up.ok) return json({ error: "Strava refuse l\u2019envoi : " + (up.j.message || up.j.error || up.status) }, 502);
    let st = up.j, activity = st.activity_id || null;
    for (let k = 0; k < 12 && !activity && !st.error; k++) {
      await new Promise((r2) => setTimeout(r2, 2e3));
      const r = await fetch(API + "/uploads/" + st.id, { headers: { Authorization: "Bearer " + access } });
      st = await r.json().catch(() => ({}));
      activity = st.activity_id || null;
    }
    if (!activity && st.error) {
      const m = String(st.error).match(/activit(?:y|ies)\D+(\d{5,})/i);
      if (/duplicate/i.test(st.error) && m) activity = Number(m[1]);
      else return json({ error: "Strava : " + st.error }, 502);
    }
    if (!activity) return json({ ok: true, pending: true, message: "Envoy\xE9 : Strava finit de traiter l\u2019activit\xE9, elle appara\xEEtra dans quelques instants." });
    await db.from("strava_exports").upsert({ session_id: sid, user_id: user.id, activity_id: activity, sport_type: used, created_at: (/* @__PURE__ */ new Date()).toISOString() });
    return json({ ok: true, activity_id: activity, url: "https://www.strava.com/activities/" + activity, sport_type: used });
  }
  return json({ error: "Op\xE9ration inconnue" }, 400);
});
