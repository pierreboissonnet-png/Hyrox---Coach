// Fonction « strava » : liaison du compte Strava et export d'une séance en « Hybrid Racing ».
// À déployer AVEC vérification JWT (appelée par l'app connectée). Index généré : node outils/build-strava.mjs
// Secrets Supabase (Edge Functions › Secrets) : STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET
// (application Strava créée sur strava.com/settings/api), facultatif STRAVA_SPORT_TYPE (défaut HybridRacing).
//
// op « config »     : identifiant public de l'application Strava (pour la page d'autorisation)
// op « connect »    : échange le code d'autorisation contre les jetons Strava (gardés côté serveur)
// op « status »     : compte Strava relié ? + séances déjà exportées
// op « disconnect » : délie le compte
// op « export »     : envoie la séance (tours, FC) sur Strava ; renvoie le lien de l'activité
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildTcx, stravaText, stravaTag } from '../../../src/lib/strava.js'
import { normPlan } from '../../../src/lib/hyrox.js'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const API = 'https://www.strava.com/api/v3'
const CID = () => Deno.env.get('STRAVA_CLIENT_ID') || ''
const SECRET = () => Deno.env.get('STRAVA_CLIENT_SECRET') || ''

async function tokenRequest(params: Record<string, string>) {
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: CID(), client_secret: SECRET(), ...params }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Strava : ' + (j.message || r.status))
  return j
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: u } = await db.auth.getUser(jwt)
  const user = u && u.user
  if (!user) return json({ error: 'Connexion requise' }, 401)
  if (!CID() || !SECRET()) return json({ error: "Strava n'est pas encore configuré (secrets STRAVA_CLIENT_ID et STRAVA_CLIENT_SECRET)", setup: true }, 503)
  const op = body.op || 'status'

  if (op === 'config') return json({ client_id: CID() })

  if (op === 'connect') {
    const code = String(body.code || '')
    if (!code) return json({ error: 'Code manquant' }, 400)
    try {
      const t = await tokenRequest({ code, grant_type: 'authorization_code' })
      if (body.scope && !String(body.scope).includes('activity:write')) return json({ error: 'Sur Strava, laissez cochée l’autorisation d’envoyer des activités' }, 400)
      const a = t.athlete || {}
      await db.from('strava_links').upsert({ user_id: user.id, athlete_id: a.id || null, athlete_name: [a.firstname, a.lastname].filter(Boolean).join(' ') || null, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(), updated_at: new Date().toISOString() })
      return json({ ok: true, athlete_name: [a.firstname, a.lastname].filter(Boolean).join(' ') })
    } catch (e) { return json({ error: (e as Error).message }, 400) }
  }

  const { data: link } = await db.from('strava_links').select('*').eq('user_id', user.id).maybeSingle()

  if (op === 'status') {
    const { data: ex } = await db.from('strava_exports').select('session_id,activity_id,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(200)
    return json({ connected: !!link, athlete_name: link ? link.athlete_name : null, exports: ex || [] })
  }

  if (op === 'disconnect') {
    if (link) { try { await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + link.access_token } }) } catch (_) { /* déjà délié */ } }
    await db.from('strava_links').delete().eq('user_id', user.id)
    return json({ ok: true })
  }

  if (op === 'export') {
    if (!link) return json({ error: "Reliez d'abord votre compte Strava (Réglages › Strava)", connect: true }, 400)
    const sid = String(body.session_id || '')
    const { data: s } = await db.from('sessions').select('id,name,kind,team_id,athletes,names,plan,data').eq('id', sid).maybeSingle()
    if (!s) return json({ error: 'Séance introuvable' }, 404)
    const slot = s.athletes && s.athletes.A === user.id ? 'A' : s.athletes && s.athletes.B === user.id ? 'B' : null
    if (!slot) return json({ error: 'Seuls les athlètes de la séance peuvent l’exporter' }, 403)
    const { data: done } = await db.from('strava_exports').select('activity_id').eq('session_id', sid).eq('user_id', user.id).maybeSingle()
    if (done && done.activity_id) return json({ ok: true, activity_id: done.activity_id, url: 'https://www.strava.com/activities/' + done.activity_id, already: true })

    // Jeton Strava à jour
    let access = link.access_token
    if (Date.parse(link.expires_at) < Date.now() + 120e3) {
      try {
        const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: link.refresh_token })
        access = t.access_token
        await db.from('strava_links').update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id)
      } catch (e) { return json({ error: 'Liaison Strava expirée : reliez à nouveau votre compte', connect: true }, 400) }
    }

    let plan = s.plan
    if (!plan && s.team_id) { const { data: t } = await db.from('teams').select('plan').eq('id', s.team_id).maybeSingle(); plan = t ? t.plan : null }
    const { data: hr } = await db.from('hr_series').select('t,bpm,offset_s').eq('session_id', sid).eq('user_id', user.id).maybeSingle()
    const other = slot === 'A' ? 'B' : 'A'
    let partner = null
    if (s.athletes && s.athletes[other]) { const { data: p } = await db.from('profiles').select('display_name').eq('id', s.athletes[other]).maybeSingle(); partner = (p && p.display_name) || (s.names && s.names[other]) || null }
    else if (s.names && s.names[other]) partner = s.names[other]
    const tcx = buildTcx(s, hr)
    if (!tcx) return json({ error: 'Séance pas encore chronométrée' }, 400)
    const { name, description } = stravaText(s, plan ? normPlan(plan) : null, partner)
    const tag = stravaTag(s.kind)

    async function upload(sportType: string) {
      const f = new FormData()
      f.append('file', new Blob([tcx], { type: 'application/xml' }), 'hyrox.tcx')
      f.append('data_type', 'tcx')
      f.append('name', name)
      f.append('description', description + '\n#' + tag + ' · exporté par Hyrox Coach')
      f.append('sport_type', sportType)
      f.append('external_id', 'hyrox-' + sid + '-' + slot)
      const r = await fetch(API + '/uploads', { method: 'POST', headers: { Authorization: 'Bearer ' + access }, body: f })
      return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) }
    }
    const wanted = Deno.env.get('STRAVA_SPORT_TYPE') || 'HybridRacing'
    let used = wanted
    let up = await upload(wanted)
    if (!up.ok && /sport.?type/i.test(JSON.stringify(up.j))) { used = 'Workout'; up = await upload(used) }   // type pas encore ouvert dans l'API Strava
    if (!up.ok) return json({ error: 'Strava refuse l’envoi : ' + (up.j.message || up.j.error || up.status) }, 502)

    // Strava traite le fichier en quelques secondes
    let st = up.j, activity = st.activity_id || null
    for (let k = 0; k < 12 && !activity && !st.error; k++) {
      await new Promise(r => setTimeout(r, 2000))
      const r = await fetch(API + '/uploads/' + st.id, { headers: { Authorization: 'Bearer ' + access } })
      st = await r.json().catch(() => ({}))
      activity = st.activity_id || null
    }
    if (!activity && st.error) {
      const m = String(st.error).match(/activit(?:y|ies)\D+(\d{5,})/i)
      if (/duplicate/i.test(st.error) && m) activity = Number(m[1])
      else return json({ error: 'Strava : ' + st.error }, 502)
    }
    if (!activity) return json({ ok: true, pending: true, message: 'Envoyé : Strava finit de traiter l’activité, elle apparaîtra dans quelques instants.' })
    await db.from('strava_exports').upsert({ session_id: sid, user_id: user.id, activity_id: activity, sport_type: used, created_at: new Date().toISOString() })
    return json({ ok: true, activity_id: activity, url: 'https://www.strava.com/activities/' + activity, sport_type: used })
  }
  return json({ error: 'Opération inconnue' }, 400)
})
