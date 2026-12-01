// Bips sonores du chrono : repères de relais (mi-relais, 5 dernières secondes, changement)
let C = null
/** À appeler lors d'un geste de l'utilisateur (iPhone : le son n'est autorisé qu'après un toucher) */
export function unlockAudio() {
  // iPhone : sans cela, le son Web Audio est coupé par le bouton silencieux et pendant qu'une autre app joue
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback' } catch {}
  try {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const first = !C; C = C || new A(); if (C.state !== 'running') C.resume()
    if (first) { const b = C.createBuffer(1, 1, 22050), s = C.createBufferSource(); s.buffer = b; s.connect(C.destination); s.start(0) }   // « amorce » silencieuse, dans le geste de l'utilisateur
  } catch {}
}
// Débloque le son dès le premier toucher n'importe où dans l'app (iPhone exige un geste : toucher, clic)
if (typeof window !== 'undefined') ['touchend', 'click', 'keydown'].forEach(ev => addEventListener(ev, unlockAudio, { passive: true, capture: true }))
function tone(f, dur, at = 0, vol = 0.18) {
  try {
    if (!C) unlockAudio(); if (!C) return
    if (C.state !== 'running') C.resume()
    const t = C.currentTime + at, o = C.createOscillator(), g = C.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + dur - 0.02); g.gain.linearRampToValueAtTime(0, t + dur)
    o.connect(g); g.connect(C.destination); o.start(t); o.stop(t + dur + 0.03)
  } catch {}
}
const vib = p => { try { navigator.vibrate && navigator.vibrate(p) } catch {} }
export const BEEP = {
  tick: () => { tone(1000, 0.09); vib(40) },                                   // 5 dernières secondes : un bip court par seconde
  mid: () => { tone(523, 0.16); tone(784, 0.2, 0.18); vib([60, 60, 60]) },        // mi-relais : deux notes montantes, plus graves
  change: () => { tone(1480, 0.14); tone(1480, 0.14, 0.2); vib([150, 80, 150]) }, // changement : double bip aigu
}
/**
 * Repères franchis entre deux instants d'un relais (secondes écoulées prev → e) pour une durée prévue T :
 * 'mid' à T/2 (relais d'au moins 16 s), 'tick' à T−5 … T−1, 'change' à T.
 */
export function relayCues(prev, e, T, { mid = true } = {}) {
  if (!(T > 0) || e <= prev) return []
  const out = [], cross = x => prev < x && e >= x
  if (mid && T >= 16 && cross(T / 2)) out.push('mid')
  for (let k = 5; k >= 1; k--) { const x = T - k; if (x > 0 && (!mid || T < 16 || x > T / 2) && cross(x)) out.push('tick') }
  if (cross(T)) out.push('change')
  return out
}
