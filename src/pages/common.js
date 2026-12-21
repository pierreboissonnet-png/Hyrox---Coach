// Aides partagées entre les écrans.
import { todayISO } from '../lib/hyrox.js'
import { sportLabel } from '../lib/formats.js'

export const plansOf = teams => Object.fromEntries(teams.map(t => [t.id, t.plan || {}]))
export const activeTeams = (teams, uid) => teams.filter(t => t.members.some(m => m.user_id === uid && !m.left_at))
export const partnerOf = (team, uid) => team && team.members.find(m => m.user_id !== uid)
export function nameOf(uid, teams, me) {
  if (me && uid === me.id) return me.display_name || 'Moi'
  for (const t of teams) { const m = t.members.find(x => x.user_id === uid); if (m) return m.profile.display_name || '?' }
  return 'Partenaire'
}
export function profileOf(uid, teams, me) {
  if (me && uid === me.id) return me
  for (const t of teams) { const m = t.members.find(x => x.user_id === uid); if (m) return m.profile }
  return null
}
export const upcoming = races => races.filter(r => r.race_date >= todayISO()).sort((a, b) => a.race_date.localeCompare(b.race_date))
/** Course qui pilote le programme : le prochain objectif principal (A), sinon la prochaine course */
export const mainRace = races => { const U = upcoming(races); return U.find(r => r.priority === 'A') || U[0] }
export const PRIORITY = { A: 'Objectif principal', B: 'Course importante', C: 'Préparation' }
export const teamName = (teams, id) => (teams.find(t => t.id === id) || {}).name
export const RACE_TYPE = r => sportLabel(r) || `${r.format === 'duo' ? 'Duo' : r.format === 'relais' ? 'Relais' : 'Solo'} · ${r.division === 'pro' ? 'Pro' : 'Open'}${r.category ? ' · ' + r.category : ''}`
export const KIND = { entrainement: 'Entraînement', simulation: 'Simulation', course: 'Course' }

/** Personnes connues (membres actuels ou anciens de mes duos), pour confier le pointage */
export function knownUsers(teams, uid) {
  const m = new Map()
  teams.forEach(t => t.members.forEach(x => { if (x.user_id !== uid && x.profile) m.set(x.user_id, x.profile) }))
  return [...m.values()].sort((a, b) => (a.display_name || '').localeCompare(b.display_name || ''))
}
export const isAthlete = (s, uid) => !!(s.athletes && Object.values(s.athletes).includes(uid))
export const isKeeperOnly = (s, uid, teams) => s.timekeeper === uid && !isAthlete(s, uid) && s.owner !== uid && !(s.team_id && teams.some(t => t.id === s.team_id && t.members.some(m => m.user_id === uid && !m.left_at)))
export const athleteNames = s => ['A', 'B', 'C', 'D'].map(w => s.names && s.names[w]).filter(Boolean).join(' & ')

// Équipes : duo (2), relais Hyrox (4), groupe (HH, marathon, 10 km… jusqu'à 30)
export const TEAM_KINDS = { duo: { label: 'Duo', max: 2, color: '#30d158', icon: 'team' }, relais: { label: 'Relais', max: 4, color: '#ff9f0a', icon: 'team' }, groupe: { label: 'Groupe', max: 30, color: '#5e5ce6', icon: 'team' } }
export const kindOf = t => (t && TEAM_KINDS[t.kind]) ? t.kind : 'duo'
export const isDuo = t => kindOf(t) === 'duo'
export const activeMembers = t => t.members.filter(m => !m.left_at)
/** Sous-titre d'une équipe dans les listes */
export function teamSub(t, uid) {
  const k = kindOf(t), A = activeMembers(t)
  if (k === 'duo') { const p = partnerOf(t, uid); return p ? 'Avec ' + p.profile.display_name : 'Code à partager : ' + t.invite_code }
  const others = A.filter(m => m.user_id !== uid).map(m => m.profile.display_name)
  return TEAM_KINDS[k].label + ' · ' + A.length + '/' + TEAM_KINDS[k].max + (others.length ? ' · ' + others.slice(0, 3).join(', ') + (others.length > 3 ? '…' : '') : ' · code ' + t.invite_code)
}
