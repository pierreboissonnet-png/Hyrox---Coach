// Bips de relais pendant le chrono : composant invisible + interrupteur
import React, { useEffect, useRef } from 'react'
import { useApp } from '../App.jsx'
import { Icon } from '../ui.jsx'
import { BEEP, relayCues, unlockAudio } from '../lib/beep.js'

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
