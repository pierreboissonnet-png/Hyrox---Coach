// Logique du chrono réutilisée côté serveur (fonction watch-live) quand AUCUN téléphone ne pointe la séance :
// la montre suffit alors (boutons ou relais automatiques). Même code que le chrono de l'app, sans interface.
import { normPlan, planRelays, STATION } from './hyrox.js'
import { normData, actions, isDuoSession } from './session.js'
import { isCustom, stepLabel, exLabel } from './custom.js'
import { hyroxView, customView, applyTap } from './live.js'

/** Écran montre d'une séance (s = ligne sessions, teamPlan = plan du duo ou null) */
export function buildLive(s, teamPlan, who) {
  const tp = teamPlan ? normPlan(teamPlan) : null
  if (isCustom(s)) return customView(s, who, { stepLabel, exLabel, relaysOf: ex => tp && STATION[ex] ? planRelays(tp, ex) : [], team: tp })
  return hyroxView(s, normData(s.data), normPlan(s.plan || teamPlan || null), who, isDuoSession(s), actions)
}
/** Applique dans l'ordre des taps de la montre ; renvoie les nouvelles données (ou null si aucun n'a pu s'appliquer) */
export function applyTaps(s, teamPlan, who, taps) {
  let cur = { ...s, data: isCustom(s) ? s.data : normData(s.data) }, changed = false
  for (const t of [...taps].sort((a, b) => a.at_ms - b.at_ms)) {
    const v = buildLive(cur, teamPlan, who)
    const nd = applyTap(v, cur.data, t.action, Number(t.at_ms), t.user_id || null)
    if (nd) { cur = { ...cur, data: nd }; changed = true }
  }
  return changed ? cur.data : null
}
