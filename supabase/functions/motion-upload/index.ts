// Fonction « motion-upload » : reçoit de l'app iPhone les mouvements du poignet enregistrés par la montre pendant une séance.
// Authentification : jeton personnel de l'app iPhone (en-tête « x-sync-token »), comme health-sync et watch-live.
// À déployer SANS vérification JWT : supabase functions deploy motion-upload --no-verify-jwt
// Corps : le fichier .hxm (compressé zlib). En-têtes : x-session-id, x-start-ms, x-count.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-token, x-session-id, x-start-ms, x-count, x-encoding, x-file', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
async function sha(s: string) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...h].map(x => x.toString(16).padStart(2, '0')).join('') }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)
  const raw = String(req.headers.get('x-sync-token') || '').trim()
  if (raw.length < 20) return json({ error: 'Jeton manquant' }, 401)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: tok } = await db.from('health_tokens').select('user_id').eq('token_hash', await sha(raw)).maybeSingle()
  if (!tok) return json({ error: 'Jeton inconnu ou révoqué' }, 401)
  const uid = tok.user_id
  const { data: prof } = await db.from('profiles').select('consent_health').eq('id', uid).single()
  if (!prof || !prof.consent_health) return json({ error: "Activez « Données de santé » dans l'app" }, 403)

  const sid = String(req.headers.get('x-session-id') || '')
  const start = Math.round(Number(req.headers.get('x-start-ms')) || 0)
  if (!/^[0-9a-f-]{36}$/.test(sid) || start < 1.6e12) return json({ error: 'Séance ou heure de début manquante' }, 400)
  const { data: s } = await db.from('sessions').select('id,athletes,owner').eq('id', sid).maybeSingle()
  if (!s) return json({ error: 'Séance introuvable' }, 404)
  const mine = s.owner === uid || (s.athletes && (s.athletes.A === uid || s.athletes.B === uid))
  if (!mine) return json({ error: "Vous n'êtes pas dans cette séance" }, 403)

  const body = new Uint8Array(await req.arrayBuffer())
  if (body.length < 100 || body.length > 40e6) return json({ error: 'Fichier vide ou trop gros' }, 400)
  const path = `${uid}/${sid}/${start}.hxm`
  const up = await db.storage.from('motion').upload(path, body, { contentType: 'application/octet-stream', upsert: true })
  if (up.error) return json({ error: up.error.message }, 500)
  const { error } = await db.from('motion_recordings').upsert({ session_id: sid, user_id: uid, start_ms: start, samples: Math.round(Number(req.headers.get('x-count')) || 0) || null, bytes: body.length, path }, { onConflict: 'session_id,user_id,start_ms' })
  if (error) return json({ error: error.message }, 500)
  return json({ ok: true, path, bytes: body.length })
})
