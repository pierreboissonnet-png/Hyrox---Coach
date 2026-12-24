// Fonction « watch-live » : lien entre l'Apple Watch (ou l'app iPhone) et la séance en cours.
// Authentification : le jeton personnel de l'app iPhone (en-tête « x-sync-token »), comme health-sync.
// À déployer SANS vérification JWT : supabase functions deploy watch-live --no-verify-jwt
//
// op « sessions » : séances du moment où l'utilisateur est athlète (chrono ouvert, commencée depuis moins de 6 h, ou prévue aujourd'hui)
// op « tick »     : FC du moment + boutons touchés sur la montre ; renvoie l'écran à afficher (live_view)
// op « end »      : fin de séance sur la montre (efface la FC en direct)
// op « delete »   : suppression d'une séance pas terminée (glisser sur la liste de la montre)
// op « generate » : la montre crée seule une séance générée (durée, objectif, matériel) — sans l'iPhone
import { createClient } from 'npm:@supabase/supabase-js@2'
// Logique du chrono de l'app (même code) : regroupée dans index.ts par outils/build-watch-live.mjs
import { buildLive, applyTaps } from '../../../src/lib/serverlive.js'
import { generateSession } from '../../../src/lib/generator.js'
import { emptyCustom } from '../../../src/lib/custom.js'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
async function sha(s: string) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...h].map(x => x.toString(16).padStart(2, '0')).join('') }

// Mêmes zones que l'app (src/lib/hr.js) : FC de début des zones 2 à 5
function zonesOf(p: any) {
  const z = p && p.hr_zones
  if (z && z.length === 5 && z[1] > 0) return z
  const m = (p && p.hr_max) || (p && p.birth_year ? Math.round(208 - 0.7 * (new Date().getFullYear() - p.birth_year)) : 190)
  return [0, Math.round(m * 0.69), Math.round(m * 0.76), Math.round(m * 0.83), Math.round(m * 0.9)]
}
const zoneOf = (z: number[], v: number) => { let k = 1; for (let i = 1; i < 5; i++) if (v >= z[i]) k = i + 1; return k }
// Athlète A, B (duo) ou C, D (relais à 4)
const slotOf = (s: any, uid: string) => (s.athletes && ['A', 'B', 'C', 'D'].find(w => s.athletes[w] === uid)) || null
function finished(d: any) {
  if (!d) return false
  if (d.format === 'custom') return d.startedAt != null && (d.steps || []).length > 0 && (d.steps || []).every((x: any) => x.e != null)
  return Array.isArray(d.cp) && d.cp.length > 0 && d.cp[d.cp.length - 1] != null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  // Montre Garmin : liaison par code (avant tout jeton). Voir supabase/garmin.sql
  if (body.op === 'garmin-pair') return garminPair(body)
  const raw = String(req.headers.get('x-sync-token') || (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || '').trim()
  if (!raw || raw.length < 20) return json({ error: 'Jeton manquant' }, 401)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: tok } = await db.from('health_tokens').select('id,user_id').eq('token_hash', await sha(raw)).maybeSingle()
  if (!tok) return json({ error: 'Jeton inconnu ou révoqué' }, 401)
  const uid = tok.user_id
  const { data: prof } = await db.from('profiles').select('display_name,consent_health,hr_zones,hr_max,birth_year').eq('id', uid).single()
  if (!prof || !prof.consent_health) return json({ error: "Activez « Données de santé » dans l'app" }, 403)
  const zones = zonesOf(prof)
  const op = body.op || 'tick'

  if (op === 'sessions') {
    const from = new Date(Date.now() - 36 * 3600e3).toISOString().slice(0, 10), to = new Date(Date.now() + 36 * 3600e3).toISOString().slice(0, 10)
    const { data: list, error } = await db.from('sessions').select('id,name,kind,session_date,data,athletes,owner,updated_at')
      .or(`owner.eq.${uid},athletes->>A.eq.${uid},athletes->>B.eq.${uid},athletes->>C.eq.${uid},athletes->>D.eq.${uid}`).gte('session_date', from).lte('session_date', to).order('updated_at', { ascending: false }).limit(20)
    if (error) return json({ error: error.message }, 500)
    const unfinished = (list || []).filter(s => !finished(s.data))
    const { data: views } = unfinished.length ? await db.from('live_view').select('session_id,updated_at').in('session_id', unfinished.map(s => s.id)) : { data: [] }
    const recent = new Set((views || []).filter(v => Date.now() - Date.parse(v.updated_at) < 15 * 60e3).map(v => v.session_id))
    // Seulement les séances utiles maintenant : chrono ouvert, commencée il y a moins de 6 h, ou prévue aujourd'hui.
    // Les essais d'hier jamais terminés ou jamais lancés ne reviennent plus sur la montre.
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today || '')) ? String(body.today) : new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
    const startedAt = (s: any) => s.data && s.data.startedAt != null ? Number(s.data.startedAt) : null
    const open = unfinished.filter(s => recent.has(s.id) || (startedAt(s) != null ? Date.now() - startedAt(s)! < 6 * 3600e3 : s.session_date === today))
    const rank = (s: any) => recent.has(s.id) ? 0 : startedAt(s) != null ? 1 : 2
    // Ton du coach (version 2) : pour le coach vocal de la montre ; colonne absente avant le script v2 → classique
    const { data: tn } = await db.from('profiles').select('coach_tone').eq('id', uid).maybeSingle()
    return json({ me: prof.display_name, zones, tone: (tn && tn.coach_tone) || 'classique', sessions: open.sort((a, b) => rank(a) - rank(b)).map(s => ({ id: s.id, name: s.name, date: s.session_date, started: startedAt(s) != null, live: recent.has(s.id), slot: slotOf(s, uid) })) })
  }

  // Séance générée sur la montre (version 2.2) : même générateur que l'app, pour l'athlète seul
  if (op === 'generate') {
    const minutes = [20, 30, 45, 60].includes(Number(body.minutes)) ? Number(body.minutes) : 30
    const goal = ['simu', 'cardio', 'force', 'faibles'].includes(String(body.goal)) ? String(body.goal) : 'simu'
    const equip = Array.isArray(body.equip) ? body.equip.filter((x: unknown) => typeof x === 'string').slice(0, 8) : []
    const g = generateSession({ people: [{ name: prof.display_name || 'Moi', level: 'moy' }], minutes, goal, equip, seed: Math.floor(Math.random() * 1e6), mood: body.mood === 'court' ? ['court'] : [] })
    const name = g.title.split(' · ')[0]
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
    const { data: row, error } = await db.from('sessions').insert({ owner: uid, team_id: null, kind: 'entrainement', session_date: today, name, athletes: { A: uid, B: null }, names: { A: prof.display_name, B: null }, data: { ...emptyCustom(g.blocks, name), gen: g.id, byWatch: true } }).select('id').single()
    if (error) return json({ error: error.message }, 500)
    return json({ id: row.id, name, steps: g.steps })
  }

  const sid = String(body.session_id || '')
  if (!/^[0-9a-f-]{36}$/.test(sid)) return json({ error: 'Séance manquante' }, 400)

  // Suppression depuis la montre (glisser sur une séance de la liste) : séance pas terminée, mêmes droits que l'app
  // (créateur de la séance, athlète de la séance ou membre actif du duo)
  if (op === 'delete') {
    const { data: x } = await db.from('sessions').select('id,owner,team_id,athletes,data').eq('id', sid).maybeSingle()
    if (!x) return json({ ok: true })
    let allowed = x.owner === uid || !!slotOf(x, uid)
    if (!allowed && x.team_id) { const { data: m } = await db.from('team_members').select('user_id').eq('team_id', x.team_id).eq('user_id', uid).is('left_at', null).maybeSingle(); allowed = !!m }
    if (!allowed) return json({ error: 'Suppression refusée' }, 403)
    if (finished(x.data)) return json({ error: "Séance terminée : à supprimer depuis l'app" }, 409)
    const { error } = await db.from('sessions').delete().eq('id', sid)
    if (error) return json({ error: error.message }, 500)
    return json({ ok: true })
  }
  const { data: s } = await db.from('sessions').select('id,athletes,owner,timekeeper,startedAt:data->startedAt').eq('id', sid).maybeSingle()
  if (!s) return json({ error: 'Séance introuvable' }, 404)
  if (!slotOf(s, uid) && s.owner !== uid && s.timekeeper !== uid) return json({ error: "Vous n'êtes pas dans cette séance" }, 403)

  if (op === 'end') { await db.from('live_hr').delete().eq('session_id', sid).eq('user_id', uid); return json({ ok: true }) }

  const bpm = Math.round(Number(body.bpm) || 0)
  const taps = Array.isArray(body.taps) ? body.taps.slice(0, 20) : []
  // Montre Garmin : heure du tap envoyée en « il y a n ms » (pas de grands nombres sur la montre)
  for (const t of taps) if (t && t.at == null && Number(t.ago) >= 0) t.at = Date.now() - Number(t.ago)
  if (Array.isArray(body.hr_ago) && !body.hr) body.hr = body.hr_ago.filter((p: any) => Array.isArray(p)).map((p: any) => [Date.now() - Number(p[0]), Number(p[1])])
  const rows = taps.filter((t: any) => t && typeof t.a === 'string' && t.a.length < 80 && Number(t.at) > 1.6e12).map((t: any) => ({ session_id: sid, user_id: uid, action: t.a, at_ms: Math.round(Number(t.at)) }))
  // Taps et FC du moment en parallèle (latence : chaque aller-retour compte)
  const [, ins] = await Promise.all([
    bpm >= 30 && bpm <= 240 ? db.from('live_hr').upsert({ session_id: sid, user_id: uid, bpm, zone: zoneOf(zones, bpm), at: new Date().toISOString() }) : null,
    rows.length ? db.from('live_taps').insert(rows).select('id,action,at_ms') : null,
  ])
  if (ins && ins.error) return json({ error: ins.error.message }, 500)

  // FC seconde par seconde → cardio de la séance (hr_series), traité APRÈS la réponse pour ne pas retarder la montre
  let hrOk: number | null = null
  const pts = Array.isArray(body.hr) ? body.hr.filter((p: any) => Array.isArray(p) && Number(p[0]) > 1.6e12 && Number(p[1]) >= 30 && Number(p[1]) <= 240) : []
  const st = Number(s.startedAt) || null
  if (pts.length && st && slotOf(s, uid)) {
    hrOk = Math.max(...pts.map((p: any) => Number(p[0])))
    const merge = (async () => {
      const { data: cur } = await db.from('hr_series').select('t,bpm,source').eq('session_id', sid).eq('user_id', uid).maybeSingle()
      const src = String((cur && cur.source) || '')
      if (cur && !src.startsWith('Montre') && !src.startsWith('Santé (auto)')) return     // un import manuel garde la priorité
      const m = new Map<number, number>()
      if (cur && src.startsWith('Montre')) cur.t.forEach((x: number, i: number) => m.set(x, cur.bpm[i]))
      for (const [ms, b] of pts) { const k = Math.round((Number(ms) - st) / 1000); if (k >= -60 && k < 6 * 3600) m.set(k, Math.round(Number(b))) }
      const t = [...m.keys()].sort((a, b) => a - b)
      if (t.length) await db.from('hr_series').upsert({ session_id: sid, user_id: uid, t, bpm: t.map(k => m.get(k)), source: 'Montre (direct)', offset_s: 0, updated_at: new Date().toISOString() })
    })()
    const ER = (globalThis as any).EdgeRuntime
    if (ER && ER.waitUntil) ER.waitUntil(merge); else await merge
  }

  // Encouragements des spectateurs pour cet athlète (mode spectateur) : la montre choisit le bon moment
  // pour les afficher (en course ou en pause) et renvoie ceux qu'elle a montrés dans « enc_seen »
  const encP = encouragements(db, sid, slotOf(s, uid), body)

  // ---- Personne ne pointe (aucun téléphone n'a le chrono ouvert) : le serveur applique lui-même les taps
  // de la montre (boutons ou relais automatiques) et publie l'écran, avec la même logique que le chrono de l'app.
  const { data: lv0 } = await db.from('live_view').select('view,updated_at,by').eq('session_id', sid).maybeSingle()
  const pointer = !!(lv0 && lv0.by && Date.now() - Date.parse(lv0.updated_at) < 75e3)
  const mine = (ins && ins.data) || []
  if (mine.length && pointer) {
    // un téléphone pointe : il a 2,5 s pour appliquer ; passé ce délai (écran en veille…), le serveur s'en charge
    await new Promise(r => setTimeout(r, 2500))
  }
  if (mine.length || !pointer) await autonomous(db, sid, uid, mine.map((t: any) => t.id), lv0, pointer)

  // Écran à afficher. Après un tap, « wait » = écran au moment du tap : on attend (≤ 4 s) que le téléphone
  // qui pointe l'ait appliqué, pour renvoyer tout de suite le nouvel écran (au lieu du prochain envoi dans 3 s).
  const wait = typeof body.wait === 'string' ? body.wait : null
  const t0 = Date.now()
  let v: any = null
  for (;;) {
    const { data } = await db.from('live_view').select('view,updated_at').eq('session_id', sid).maybeSingle()
    v = data
    if (!wait || (v && v.view && v.view.k !== wait) || Date.now() - t0 > 4000) break
    await new Promise(r => setTimeout(r, 200))
  }
  const enc = await encP
  // Montre Garmin : temps relatifs en secondes (la montre ne lit pas bien les grands nombres)
  const g = body.client === 'garmin' && v && v.view ? garminRel(v.view) : undefined
  return json({ g, enc, slot: slotOf(s, uid), zones, zone: bpm ? zoneOf(zones, bpm) : null, view: v ? v.view : null, view_at: v ? v.updated_at : null, taps: rows.length, hr_ok: hrOk, started_at: st, now: Date.now() })
})

/** Temps relatifs pour la montre Garmin (s, à l'instant de la réponse) */
function garminRel(v: any) {
  const now = Date.now(), ago = (x: any) => x ? Math.round((now - Number(x)) / 100) / 10 : null
  return { t: v.done ? (v.end && v.t0 ? Math.round((Number(v.end) - Number(v.t0)) / 100) / 10 : null) : ago(v.t0), seg: ago(v.seg0), rel: v.rel ? ago(v.rel.s) : null,
    rest: v.rest ? Math.round((Number(v.rest) - now) / 100) / 10 : null }
}

/** Liaison d'une montre Garmin : code à 6 chiffres, puis remise du jeton (une seule fois) */
async function garminPair(body: any) {
  const device = String(body.device || '')
  if (!/^[A-Za-z0-9]{12,64}$/.test(device)) return json({ error: 'Montre inconnue' }, 400)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: row } = await db.from('garmin_pairs').select('code,token,created_at').eq('device', device).maybeSingle()
  if (row && row.token) { await db.from('garmin_pairs').delete().eq('device', device); return json({ token: row.token }) }
  if (row && Date.now() - Date.parse(row.created_at) < 14 * 60e3) return json({ code: row.code })
  await db.from('garmin_pairs').delete().lt('created_at', new Date(Date.now() - 60 * 60e3).toISOString())   // ménage
  for (let k = 0; k < 5; k++) {
    const code = String(100000 + Math.floor(Math.random() * 900000))
    const { error } = await db.from('garmin_pairs').upsert({ device, code, token: null, user_id: null, created_at: new Date().toISOString() })
    if (!error) return json({ code })
  }
  return json({ error: 'Code indisponible, réessayez' }, 500)
}

/** Encouragements à afficher (5 dernières minutes, pas encore vus) ; marque comme vus ceux renvoyés par la montre */
async function encouragements(db: any, sid: string, slot: string | null, body: any) {
  if (!slot) return []
  try {
    const seen: number[] = Array.isArray(body.enc_seen) ? body.enc_seen.map(Number).filter((x: number) => x > 0).slice(0, 50) : []
    if (seen.length) await db.rpc('spectate_seen', { sid, ids: seen, slot })
    if (body.enc === false) return []
    const { data: sp } = await db.from('spectate').select('opts,revoked').eq('session_id', sid).maybeSingle()
    if (!sp || sp.revoked || (sp.opts && sp.opts.enc === false)) return []
    const { data: L } = await db.from('spectate_msgs').select('id,name,body,shown,created_at').eq('session_id', sid).eq('kind', 'enc').eq('hidden', false)
      .in('to_slot', [slot, 'AB']).gt('created_at', new Date(Date.now() - 5 * 60e3).toISOString()).order('id').limit(20)
    return (L || []).filter((m: any) => !(m.shown && m.shown[slot]) && !seen.includes(m.id)).slice(0, 10)
      .map((m: any) => ({ id: m.id, name: m.name, body: m.body || '', at: Date.parse(m.created_at) }))
  } catch (_) { return [] }
}

/** Applique les taps non réclamés par un téléphone et (re)publie l'écran montre calculé par le serveur */
async function autonomous(db: any, sid: string, uid: string, ids: number[], lv0: any, pointer: boolean) {
  const { data: s } = await db.from('sessions').select('id,team_id,athletes,names,owner,plan,data').eq('id', sid).single()
  if (!s) return
  let teamPlan = null
  if (s.team_id) { const { data: t } = await db.from('teams').select('plan').eq('id', s.team_id).maybeSingle(); teamPlan = t ? t.plan : null }
  const ath = ['A', 'B', 'C', 'D'].map(w => s.athletes && s.athletes[w]).filter(Boolean)
  const { data: profs } = ath.length ? await db.from('profiles').select('id,display_name').in('id', ath) : { data: [] }
  const who = (w: string) => { const u = s.athletes && s.athletes[w]; const p = (profs || []).find((x: any) => x.id === u); return (p && p.display_name) || (s.names && s.names[w]) || w }
  let data = s.data
  if (ids.length) {
    const { data: claimed } = await db.from('live_taps').update({ done_by: uid }).in('id', ids).is('done_by', null).select('id,action,at_ms,user_id')
    if (claimed && claimed.length) {
      const nd = applyTaps(s, teamPlan, who, claimed)
      if (nd) { data = nd; await db.from('sessions').update({ data: nd, updated_at: new Date().toISOString() }).eq('id', sid) }
    }
  }
  if (pointer) return   // le téléphone qui pointe republiera l'écran en recevant la séance mise à jour
  const v = buildLive({ ...s, data }, teamPlan, who).view
  if (!lv0 || JSON.stringify(lv0.view) !== JSON.stringify(v) || lv0.by) await db.from('live_view').upsert({ session_id: sid, view: v, by: null, updated_at: new Date().toISOString() })
}
