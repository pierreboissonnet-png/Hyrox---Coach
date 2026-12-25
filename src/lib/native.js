// App iPhone (Capacitor) : accès aux modules natifs depuis l'app web.
// Dans un navigateur ordinaire, tout est désactivé (isNative() = false) et rien ne change.
import { api } from './api.js'

const C = () => (typeof window !== 'undefined' && window.Capacitor) || null
export const isNative = () => { const c = C(); return !!(c && c.isNativePlatform && c.isNativePlatform()) }
/** 'ios', 'android' ou 'web' */
export const platform = () => { const c = C(); return (c && c.getPlatform && c.getPlatform()) || 'web' }
export const isIOS = () => isNative() && platform() === 'ios'
export const isAndroid = () => isNative() && platform() === 'android'
const plugin = name => { const c = C(); if (!c) return null; return (c.Plugins && c.Plugins[name]) || (c.registerPlugin ? c.registerPlugin(name) : null) }
export const healthPlugin = () => isNative() ? plugin('HealthSync') : null

const b64url = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
async function sha256hex(s) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...h].map(x => x.toString(16).padStart(2, '0')).join('') }
const K = 'hx-native-health-uid'

/** État de la synchro Santé native : { available, configured, lastSync } (null hors app iPhone) */
export async function nativeHealthStatus() { const p = healthPlugin(); if (!p) return null; try { return await p.status() } catch { return null } }

/**
 * Active la synchro Santé automatique de l'app iPhone pour l'utilisateur connecté :
 * crée un jeton personnel (comme pour le Raccourci), le confie au module natif, demande l'accès à Santé,
 * puis lance une première synchro. Le module natif synchronise ensuite seul (ouverture de l'app, arrière-plan).
 */
export async function setupNativeHealth(profile, { force = false } = {}) {
  const p = healthPlugin(); if (!p || !profile || !profile.consent_health) return null
  const st = await nativeHealthStatus(); if (!st || !st.available) return st
  let same = false; try { same = localStorage.getItem(K) === profile.id } catch {}
  if (!st.configured || !same || force) {
    const token = 'hx_' + b64url(crypto.getRandomValues(new Uint8Array(32)))
    await api.health.addToken(await sha256hex(token), isAndroid() ? 'App Android (automatique)' : 'App iPhone (automatique)')
    await p.configure({ endpoint: api.health.endpoint(), token })
    try { localStorage.setItem(K, profile.id) } catch {}
    await p.requestAuthorization()
  }
  return p.syncNow()
}
/** Synchro immédiate (bouton « Synchroniser maintenant ») */
export async function nativeHealthSyncNow() { const p = healthPlugin(); if (!p) return null; return p.syncNow() }
/** Android : réglages de Health Connect (ou installation de Health Connect s'il manque) */
export async function openHealthSettings() { const p = healthPlugin(); if (p && p.openSettings) return p.openSettings() }

// ---------------------------------------------------------------- Live Activity (écran verrouillé, Dynamic Island)
let laLast = ''
/** Met à jour (ou démarre / termine) la Live Activity de la séance affichée dans le chrono */
export function liveActivity(sid, name, view, bpm, zone) {
  const p = isIOS() ? plugin('HXLive') : null; if (!p || !view || !view.t0) return
  const key = JSON.stringify([sid, view, bpm, zone]); if (key === laLast) return; laLast = key
  p.update({ sid, name: name || 'Séance', view, bpm: bpm || 0, zone: zone || 0 }).catch(() => {})
}

// ---------------------------------------------------------------- Widgets iPhone et complications Apple Watch
let glLast = ''
/** g : { race: { name, date, type, goal } | null, days: [{ date, title, detail, rest, done }] } */
export function widgetGlance(g) {
  const p = isIOS() ? plugin('HXLive') : null; if (!p || !p.glance) return
  const key = JSON.stringify(g); if (key === glLast) return; glLast = key
  p.glance(g).catch(() => {})   // ancienne app sans widgets : rien
}

// ---------------------------------------------------------------- Réveil (iOS 26, AlarmKit) et sommeil léger (montre)
const alarmPlugin = () => isIOS() ? plugin('HXAlarm') : null
/** { available, authorized, reason } */
export async function alarmStatus() { const p = alarmPlugin(); if (!p) return { available: false, reason: 'web' }; try { return await p.status() } catch { return { available: false, reason: 'module absent' } } }
export async function alarmAuthorize() { const p = alarmPlugin(); if (!p) return { authorized: false }; return p.authorize() }
let alLast = ''
/** alarms : [{ id, at (ms), title, phrase, sound, voice, smart, window }] ; [] annule tout */
export async function alarmSchedule(alarms, force = false) {
  const p = alarmPlugin(); if (!p) return null
  const key = JSON.stringify(alarms); if (key === alLast && !force) return null; alLast = key
  try { return await p.schedule({ alarms }) } catch (e) { alLast = ''; throw e }
}
// Vraie version d'iOS pour les signalements : le navigateur intégré d'iOS 26 annonce encore « iPhone OS 18_7 »
if (typeof window !== 'undefined') setTimeout(() => { if (isIOS()) alarmStatus().then(r => { if (r && r.os) window.__hxOS = r.os }).catch(() => {}) }, 1500)
export async function alarmPreview(o) { const p = alarmPlugin(); if (!p) return false; await p.preview(o); return true }

// ---------------------------------------------------------------- Apple Intelligence (modèle sur l'iPhone)
/** { available, reason } : Apple Intelligence utilisable sur cet iPhone (iPhone 15 Pro ou plus récent, iOS 26) */
export async function appleAI() { const p = isIOS() ? plugin('AppleAI') : null; if (!p) return { available: false, reason: 'web' }; try { return await p.status() } catch { return { available: false, reason: 'module absent' } } }
/** Texte généré sur l'appareil (aucune donnée ne quitte l'iPhone) */
export async function appleAIWrite(instructions, prompt) { const p = plugin('AppleAI'); const r = await p.generate({ instructions, prompt }); return r.text }

// ---------------------------------------------------------------- Apple Watch
/** État de la montre (appairée, app installée) ; renvoie aussi l'adresse et le jeton à la montre */
export async function watchStatus() { const p = isIOS() ? plugin('HXLive') : null; if (!p) return null; try { return await p.watchStatus() } catch { return null } }
