// Fonction « spectate » : mode spectateur, ouvert SANS compte avec le jeton du lien de suivi.
// À déployer SANS vérification JWT : supabase functions deploy spectate --no-verify-jwt
// (tableau de bord : Edge Functions › spectate › décocher « Verify JWT »). Tables : supabase/spectateur.sql.
//
// op « view »   : état de la course (temps, écran montre, cardio si autorisé), messages du tchat depuis « since »,
//                 état de mes encouragements ; enregistre ma présence (compteur de spectateurs)
// op « post »   : encouragement (kind 'enc', 60 caractères) ou message du tchat (kind 'chat', texte et/ou photo/vidéo)
// op « upload » : lien signé pour envoyer une photo ou une vidéo du tchat (50 Mo maximum) dans le stockage « spectate »
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const ENC_MAX = 60, CHAT_MAX = 500, MEDIA_MAX = 50 * 1024 * 1024, KEEP_DAYS = 90
const EXT: Record<string, string> = { jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', heic: 'image', mp4: 'video', mov: 'video', webm: 'video', m4v: 'video' }

function zonesOf(p: any) {
  const z = p && p.hr_zones
  if (z && z.length === 5 && z[1] > 0) return z
  const m = (p && p.hr_max) || (p && p.birth_year ? Math.round(208 - 0.7 * (new Date().getFullYear() - p.birth_year)) : 190)
  return [0, Math.round(m * 0.69), Math.round(m * 0.76), Math.round(m * 0.83), Math.round(m * 0.9)]
}
function finished(d: any) {
  if (!d) return false
  if (d.format === 'custom') return d.startedAt != null && (d.steps || []).length > 0 && (d.steps || []).every((x: any) => x.e != null)
  return Array.isArray(d.cp) && d.cp.length > 0 && d.cp[d.cp.length - 1] != null
}
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max)
const chars = (s: string) => [...s].length

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405)
  let body: any
  try { body = await req.json() } catch { return json({ error: 'JSON invalide' }, 400) }
  const token = String(body.token || '')
  if (!/^[A-Za-z0-9]{16,64}$/.test(token)) return json({ error: 'Lien invalide' }, 400)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: sp } = await db.from('spectate').select('session_id,opts,revoked').eq('token', token).maybeSingle()
  if (!sp || sp.revoked) return json({ error: "Ce lien de suivi n'existe pas ou a été désactivé" }, 404)
  const sid = sp.session_id, opts = { hr: true, plan: true, enc: true, chat: true, ...(sp.opts || {}) }
  const { data: s } = await db.from('sessions').select('id,name,kind,session_date,athletes,names,team_id,plan,data,updated_at').eq('id', sid).maybeSingle()
  if (!s) return json({ error: 'Séance introuvable' }, 404)
  const done = finished(s.data)
  // Le suivi expire 24 h après la course
  if (done && Date.now() - Date.parse(s.updated_at) > 24 * 3600e3) return json({ error: 'Ce suivi est terminé (24 h après la course).', expired: true }, 410)
  const viewer = String(body.viewer || '')
  const okViewer = /^[A-Za-z0-9_-]{8,64}$/.test(viewer)
  const op = body.op || 'view'

  if (Math.random() < 0.02) purge(db)   // ménage des photos et vidéos de plus de 90 jours, de temps en temps

  if (op === 'view') {
    const slots = ['A', 'B'].filter(w => s.athletes && s.athletes[w])
    const ids = slots.map(w => s.athletes[w])
    let teamPlan = null
    if (s.team_id && !s.plan) { const { data: t } = await db.from('teams').select('plan,name').eq('id', s.team_id).maybeSingle(); teamPlan = t ? t.plan : null }
    const { data: team } = s.team_id ? await db.from('teams').select('name').eq('id', s.team_id).maybeSingle() : { data: null }
    const since = Math.max(0, Number(body.since) || 0)
    const [{ data: profs }, { data: lv }, hrNow, series, { data: chat }, mine, nEnc, viewers] = await Promise.all([
      ids.length ? db.from('profiles').select('id,display_name,hr_zones,hr_max,birth_year').in('id', ids) : Promise.resolve({ data: [] }),
      db.from('live_view').select('view,updated_at').eq('session_id', sid).maybeSingle(),
      opts.hr ? db.from('live_hr').select('user_id,bpm,zone,at').eq('session_id', sid).then((r: any) => r.data || []) : Promise.resolve([]),
      opts.hr && body.series ? db.from('hr_series').select('user_id,t,bpm').eq('session_id', sid).then((r: any) => r.data || []) : Promise.resolve(null),
      opts.chat ? db.from('spectate_msgs').select('id,name,viewer,body,media,media_type,race_s,seg,created_at').eq('session_id', sid).eq('kind', 'chat').eq('hidden', false).gt('id', since).order('id').limit(200) : Promise.resolve({ data: [] }),
      okViewer ? db.from('spectate_msgs').select('id,body,to_slot,shown,created_at').eq('session_id', sid).eq('kind', 'enc').eq('viewer', viewer).order('id', { ascending: false }).limit(5).then((r: any) => r.data || []) : Promise.resolve([]),
      db.from('spectate_msgs').select('id', { count: 'exact', head: true }).eq('session_id', sid).eq('kind', 'enc').then((r: any) => r.count || 0),
      db.from('spectate_viewers').select('name,seen_at').eq('session_id', sid).gt('seen_at', new Date(Date.now() - 120e3).toISOString()).then((r: any) => r.data || []),
    ])
    if (okViewer) db.from('spectate_viewers').upsert({ session_id: sid, viewer, name: clean(body.name, 24) || null, seen_at: new Date().toISOString() }).then(() => {})
    const slotOf = (uid: string) => slots.find(w => s.athletes[w] === uid) || null
    const prof = (w: string) => (profs || []).find((p: any) => p.id === s.athletes[w])
    const names: Record<string, string> = {}
    slots.forEach(w => { const p = prof(w); names[w] = (p && p.display_name) || (s.names && s.names[w]) || w })
    const zones: Record<string, number[]> = {}
    if (opts.hr) slots.forEach(w => { zones[w] = zonesOf(prof(w)) })
    const hr: Record<string, unknown> = {}
    for (const r of hrNow as any[]) { const w = slotOf(r.user_id); if (w && Date.now() - Date.parse(r.at) < 60e3) hr[w] = { bpm: r.bpm, zone: r.zone, at: Date.parse(r.at) } }
    let hrSeries: Record<string, unknown> | null = null
    if (series) {
      hrSeries = {}
      for (const r of series as any[]) {
        const w = slotOf(r.user_id); if (!w || !Array.isArray(r.t)) continue
        const t: number[] = [], bpm: number[] = []
        let last = -1e9
        r.t.forEach((x: number, k: number) => { if (x - last >= 5) { t.push(x); bpm.push(r.bpm[k]); last = x } })   // un point toutes les 5 s
        hrSeries[w] = { t, bpm }
      }
    }
    const msgs = (chat || []) as any[]
    const paths = msgs.filter(m => m.media).map(m => m.media)
    const urls: Record<string, string> = {}
    if (paths.length) {
      const { data: signed } = await db.storage.from('spectate').createSignedUrls(paths, 6 * 3600)
      ;(signed || []).forEach((x: any) => { if (x.signedUrl) urls[x.path] = x.signedUrl })
    }
    let view = lv ? lv.view : null
    if (view && !opts.plan) view = { ...view, pass: null, gap: null }
    return json({
      session: { name: s.name, kind: s.kind, date: s.session_date, team: team ? team.name : null, data: s.data, plan: opts.plan ? (s.plan || teamPlan) : null, done },
      names, slots, opts, zones, hr, hrSeries, view, view_at: lv ? lv.updated_at : null,
      chat: msgs.map(m => ({ id: m.id, name: m.name, me: okViewer && m.viewer === viewer, body: m.body, media: m.media ? urls[m.media] || null : null, media_type: m.media_type, race_s: m.race_s, seg: m.seg, at: m.created_at })),
      mine: (mine as any[]).map(m => ({ id: m.id, body: m.body, to: m.to_slot, shown: m.shown, at: m.created_at })),
      enc_count: nEnc, viewers: (viewers as any[]).length, viewer_names: [...new Set((viewers as any[]).map(v => v.name).filter(Boolean))].slice(0, 6),
      now: Date.now(),
    })
  }

  if (!okViewer) return json({ error: 'Spectateur inconnu' }, 400)
  const name = clean(body.name, 24)
  if (!name) return json({ error: 'Indiquez votre prénom' }, 400)

  if (op === 'upload') {
    if (!opts.chat) return json({ error: 'Le tchat est désactivé pour cette course' }, 403)
    const ext = String(body.ext || '').toLowerCase()
    if (!EXT[ext]) return json({ error: 'Format non pris en charge (photo JPG/PNG/HEIC, vidéo MP4/MOV)' }, 400)
    if (!(Number(body.size) > 0) || Number(body.size) > MEDIA_MAX) return json({ error: 'Fichier trop lourd (50 Mo maximum)' }, 413)
    const path = `${sid}/${crypto.randomUUID()}.${ext}`
    const { data, error } = await db.storage.from('spectate').createSignedUploadUrl(path)
    if (error) return json({ error: error.message }, 500)
    return json({ path, token: data.token, signedUrl: data.signedUrl, type: EXT[ext] })
  }

  if (op === 'post') {
    const kind = body.kind === 'enc' ? 'enc' : 'chat'
    const since = new Date(Date.now() - (kind === 'enc' ? 15e3 : 1500)).toISOString()
    const { count } = await db.from('spectate_msgs').select('id', { count: 'exact', head: true }).eq('session_id', sid).eq('viewer', viewer).eq('kind', kind).gt('created_at', since)
    if (count) return json({ error: kind === 'enc' ? 'Un encouragement toutes les 15 secondes au plus' : 'Doucement 🙂' }, 429)
    const row: any = { session_id: sid, kind, viewer, name }
    // Moment de la course à l'envoi (repère dans le résumé des athlètes)
    const st = s.data && s.data.startedAt
    if (st) row.race_s = Math.max(0, Math.round((Date.now() - st) / 1000))
    const { data: lv } = await db.from('live_view').select('view').eq('session_id', sid).maybeSingle()
    row.seg = done ? 'Arrivée' : !st ? 'Avant le départ' : (lv && lv.view && lv.view.title) || null
    if (kind === 'enc') {
      if (!opts.enc) return json({ error: 'Les encouragements sont désactivés pour cette course' }, 403)
      const text = clean(body.body, 200)
      if (!text || chars(text) > ENC_MAX) return json({ error: `Un petit mot de ${ENC_MAX} caractères maximum` }, 400)
      const to = ['A', 'B', 'AB'].includes(body.to) ? body.to : 'AB'
      if (to !== 'A' && !(s.athletes && s.athletes.B)) row.to_slot = 'A'; else row.to_slot = to
      row.body = text
    } else {
      if (!opts.chat) return json({ error: 'Le tchat est désactivé pour cette course' }, 403)
      const text = clean(body.body, CHAT_MAX + 50)
      if (chars(text) > CHAT_MAX) return json({ error: `${CHAT_MAX} caractères maximum` }, 400)
      const media = body.media ? String(body.media) : null
      if (media) {
        if (!new RegExp(`^${sid}/[0-9a-f-]{36}\\.[a-z0-9]{2,5}$`).test(media)) return json({ error: 'Fichier invalide' }, 400)
        const ext = media.split('.').pop()!
        row.media = media; row.media_type = EXT[ext] || 'image'
      }
      if (!text && !media) return json({ error: 'Message vide' }, 400)
      row.body = text || null
    }
    const { data, error } = await db.from('spectate_msgs').insert(row).select('id,created_at').single()
    if (error) return json({ error: error.message }, 500)
    return json({ ok: true, id: data.id, at: data.created_at })
  }
  return json({ error: 'Opération inconnue' }, 400)
})

/** Photos et vidéos du tchat gardées 90 jours (les athlètes ont le temps de les télécharger) */
async function purge(db: any) {
  try {
    const { data } = await db.from('spectate_msgs').select('id,media').not('media', 'is', null).lt('created_at', new Date(Date.now() - KEEP_DAYS * 864e5).toISOString()).limit(100)
    if (!data || !data.length) return
    await db.storage.from('spectate').remove(data.map((m: any) => m.media))
    await db.from('spectate_msgs').update({ media: null, body: '📷 média expiré' }).in('id', data.map((m: any) => m.id)).is('body', null)
    await db.from('spectate_msgs').update({ media: null }).in('id', data.map((m: any) => m.id))
  } catch (_) { /* sans gravité */ }
}
