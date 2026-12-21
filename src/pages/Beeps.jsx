// Bips de relais pendant le chrono : composant invisible + interrupteur
import React, { useEffect, useRef } from 'react'
import { useApp } from '../App.jsx'
import { Icon } from '../ui.jsx'
import { BEEP, relayCues, unlockAudio } from '../lib/beep.js'
import { say, canSpeak, stepLine, gapLine, changeLine, toneOf } from '../lib/tone.js'

export const beepsOn = settings => settings.beeps !== false
/** k : identifiant du relais (ou de l'effort) en cours ; e : secondes écoulées ; T : durée prévue */
export function RelayBeeper({ k, e, T, mid = true }) {
  const { settings } = useApp(), ref = useRef({ k: null, prev: 0 })
  useEffect(() => {
    const r = ref.current
    if (r.k !== k) { ref.current = { k, prev: e < 1.5 ? 0 : e }; if (!(e < 1.5)) return }
    const prev = ref.current.prev; ref.current.prev = e
    if (!beepsOn(settings) || !(T > 0) || e - prev > 2) return   // retour d'arrière-plan : pas de rafale de bips en retard
    const cues = relayCues(prev, e, T, { mid }); const last = cues[cues.length - 1]
    if (last) BEEP[last]()
  }, [k, Math.floor(e * 5)])
  return null
}
export function BeepToggle() {
  const { settings, setSettings } = useApp(), on = beepsOn(settings)
  return <button className="btn glass small" onClick={() => { unlockAudio(); setSettings({ beeps: !on }); if (!on) BEEP.change() }} aria-pressed={on} title="Bip à mi-relais, un bip par seconde les 5 dernières secondes, double bip au changement">
    <Icon name={on ? 'sound' : 'mute'} size={16} />Bips {on ? 'activés' : 'coupés'}</button>
}
/** Écoute des bips : mi-relais, compte à rebours, changement */
export function BeepTest() {
  return <button className="btn plain small" onClick={() => { unlockAudio(); BEEP.mid(); setTimeout(BEEP.tick, 700); setTimeout(BEEP.tick, 1700); setTimeout(BEEP.change, 2700) }}>Tester le son</button>
}

/** Coach vocal (version 2) : annonce chaque étape, l'écart au plan et les changements de relais, dans le ton choisi.
 * La voix sort par le haut-parleur ou les écouteurs du téléphone (AirPods). view = écran montre de la séance. */
export const voiceOn = settings => settings.voice === true
export function VoiceCoach({ view, calm }) {
  const { settings, profile } = useApp(), ref = useRef({ k: null, rel: null, warned: null })
  // Garde-fou : cardio en zone 5 (au-delà du seuil) → ton classique
  const tone = calm ? 'classique' : toneOf(profile)
  useEffect(() => {
    if (!voiceOn(settings) || !view || !view.k || view.k === 'start') return
    const r = ref.current
    if (r.k === view.k) return
    const first = r.k == null; r.k = view.k
    if (first || view.done) { if (view.done) say(tone === 'sergent' ? 'Terminé. Repos, soldat. Tu l’as mérité.' : 'Séance terminée. Bravo !'); return }
    const relW = view.rel ? view.rel.w : null
    if (relW && r.rel && relW !== r.rel) { r.rel = relW; say(changeLine(tone, view.names && view.names[relW])); return }
    r.rel = relW
    const parts = [stepLine(tone, view.title, view.rel ? view.rel.T : view.segT)]
    if (view.gap != null) parts.push(gapLine(tone, view.gap, Date.now() / 1000))
    say(parts.join(' '))
  }, [view && view.k, settings.voice])
  return null
}
export function VoiceToggle() {
  const { settings, setSettings } = useApp(), on = voiceOn(settings)
  if (!canSpeak()) return null
  return <button className="btn glass small" onClick={() => { unlockAudio(); setSettings({ voice: !on }); if (!on) say('Coach vocal activé.') }} aria-pressed={on} title="Annonce les étapes, l’écart au plan et les relais (écouteurs ou haut-parleur)">
    <Icon name={on ? 'sound' : 'mute'} size={16} />Voix {on ? 'activée' : 'coupée'}</button>
}
