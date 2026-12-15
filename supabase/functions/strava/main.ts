// Fonction « strava » : liaison du compte Strava et export d'une séance en « Hybrid Racing ».
// À déployer SANS vérification JWT (le retour de Strava peut arriver dans Safari/Chrome sans session) :
// l'utilisateur est vérifié ici. Index généré : node outils/build-strava.mjs
// Application Strava : celle que chaque utilisateur saisit dans l'app (table strava_apps, conseillé : pas de
// limite d'athlètes), sinon l'application partagée des secrets STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET (facultatifs).
// Facultatif : STRAVA_SPORT_TYPE (défaut HybridRacing).
//
// op « status »     : application Strava disponible ? compte relié ? séances déjà exportées
// op « setapp »     : enregistre l'application Strava de l'utilisateur (Client ID + secret, vérifiés auprès de Strava)
// op « clearapp »   : retire cette application (et la liaison qui en dépend)
// op « begin »      : prépare la page d'autorisation Strava (client_id + state)
// op « connect »    : échange le code d'autorisation (avec state : fonctionne même sans session)
// op « disconnect » : délie le compte
// op « export »     : envoie la séance (tours, FC) sur Strava ; renvoie le lien de l'activité
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildTcx, stravaText, stravaTag } from '../../../src/lib/strava.js'
import { normPlan } from '../../../src/lib/hyrox.js'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const API = 'https://www.strava.com/api/v3'
type App = { id: string, secret: string, own: boolean }
const sharedApp = (): App | null => { const id = Deno.env.get('STRAVA_CLIENT_ID') || '', secret = Deno.env.get('STRAVA_CLIENT_SECRET') || ''; return id && secret ? { id, secret, own: false } : null }

async function tokenRequest(app: App, params: Record<string, string>) {
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...params }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e: any = new Error('Strava : ' + (j.message || r.status)); e.detail = j; throw e }
  return j
}
const limitMsg = (m: string) => /limit|exceed/i.test(m) ? 'Cette application Strava a déjà atteint son nombre d’athlètes : créez la vôtre (Strava › étape 1 ci-dessous), c’est gratuit.' : m

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const op = body.op || 'status'
  const ownApp = async (uid: string): Promise<App | null> => { const { data } = await db.from('strava_apps').select('client_id,client_secret').eq('user_id', uid).maybeSingle(); return data ? { id: data.client_id, secret: data.client_secret, own: true } : null }
  const appById = async (uid: string, cid: string | null): Promise<App | null> => { const o = await ownApp(uid), sh = sharedApp(); if (!cid) return o || sh; return o && o.id === cid ? o : sh && sh.id === cid ? sh : null }

  async function linkAccount(uid: string, app: App, code: string, scope: string) {
    const t = await tokenRequest(app, { code, grant_type: 'authorization_code' })
    if (scope && !String(scope).includes('activity:write')) throw new Error('Sur Strava, laissez cochée l’autorisation d’envoyer des activités')
    const a = t.athlete || {}, nm = [a.firstname, a.lastname].filter(Boolean).join(' ') || null
    await db.from('strava_links').upsert({ user_id: uid, client_id: app.id, athlete_id: a.id || null, athlete_name: nm, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(), updated_at: new Date().toISOString() })
    return nm
  }

  // Retour de Strava avec state : peut arriver dans un navigateur sans session Hyrox Coach
  if (op === 'connect' && body.state) {
    const { data: p } = await db.from('strava_pending').select('*').eq('state', String(body.state)).maybeSingle()
    if (!p || Date.parse(p.created_at) < Date.now() - 30 * 60e3) return json({ error: 'Lien de liaison expiré : recommencez depuis l’app (Moi › Strava)' }, 400)
    await db.from('strava_pending').delete().eq('state', p.state)
    const app = await appById(p.user_id, p.client_id)
    if (!app) return json({ error: 'Application Strava introuvable : recommencez depuis l’app' }, 400)
    try { return json({ ok: true, athlete_name: await linkAccount(p.user_id, app, String(body.code || ''), body.scope) }) }
    catch (e) { return json({ error: limitMsg((e as Error).message) }, 400) }
  }

  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: u } = await db.auth.getUser(jwt)
  const user = u && u.user
  if (!user) return json({ error: 'Connexion requise' }, 401)

  if (op === 'setapp') {
    const id = String(body.client_id || '').trim(), secret = String(body.client_secret || '').trim().toLowerCase()
    if (!/^\d{3,12}$/.test(id)) return json({ error: 'Client ID : uniquement des chiffres (ex. 123456)' }, 400)
    if (!/^[0-9a-f]{40}$/.test(secret)) return json({ error: 'Client Secret : 40 caractères (chiffres et lettres a à f). Touchez « Afficher » sur Strava avant de copier.' }, 400)
    // Vérification auprès de Strava avec un faux code : Strava dit alors si c'est l'application ou le code qui est refusé
    try { await tokenRequest({ id, secret, own: true }, { code: 'verification', grant_type: 'authorization_code' }) }
    catch (e) { if (/Application/i.test(JSON.stringify((e as any).detail || {}))) return json({ error: 'Strava ne reconnaît pas ce Client ID et ce secret : vérifiez-les' }, 400) }
    await db.from('strava_apps').upsert({ user_id: user.id, client_id: id, client_secret: secret, updated_at: new Date().toISOString() })
    return json({ ok: true })
  }

  const { data: lk } = await db.from('strava_links').select('*').eq('user_id', user.id).maybeSingle()
  const own = await ownApp(user.id), shared = sharedApp()

  if (op === 'clearapp') {
    if (lk && own && (lk.client_id === own.id || !lk.client_id)) { try { await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + lk.access_token } }) } catch (_) { /* */ } await db.from('strava_links').delete().eq('user_id', user.id) }
    await db.from('strava_apps').delete().eq('user_id', user.id)
    return json({ ok: true })
  }

  if (op === 'begin' || op === 'config') {
    const app = own || shared
    if (!app) return json({ error: 'Saisissez d’abord votre application Strava (étape 1)', setup: true }, 400)
    const state = crypto.randomUUID().replace(/-/g, '')
    await db.from('strava_pending').delete().lt('created_at', new Date(Date.now() - 3600e3).toISOString())
    await db.from('strava_pending').insert({ state, user_id: user.id, client_id: app.id })
    return json({ client_id: app.id, state })
  }

  if (op === 'connect') {   // ancien parcours (sans state), session requise
    const app = own || shared
    if (!app) return json({ error: 'Application Strava manquante', setup: true }, 400)
    try { return json({ ok: true, athlete_name: await linkAccount(user.id, app, String(body.code || ''), body.scope) }) }
    catch (e) { return json({ error: limitMsg((e as Error).message) }, 400) }
  }

  if (op === 'status') {
    const { data: ex } = await db.from('strava_exports').select('session_id,activity_id,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(200)
    return json({ connected: !!lk, athlete_name: lk ? lk.athlete_name : null, exports: ex || [], app: own ? 'own' : shared ? 'shared' : null, own_client_id: own ? own.id : null, linked_app: lk ? (own && lk.client_id === own.id ? 'own' : 'shared') : null })
  }

  if (op === 'disconnect') {
    if (lk) { try { await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + lk.access_token } }) } catch (_) { /* déjà délié */ } }
    await db.from('strava_links').delete().eq('user_id', user.id)
    return json({ ok: true })
  }

  if (op === 'export') {
    const link = lk
    if (!link) return json({ error: "Reliez d'abord votre compte Strava (Moi › Strava)", connect: true }, 400)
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
        const app = await appById(user.id, link.client_id || null)
        if (!app) throw new Error('app')
        const t = await tokenRequest(app, { grant_type: 'refresh_token', refresh_token: link.refresh_token })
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
