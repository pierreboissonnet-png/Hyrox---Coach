// Générateur avec le coach : Apple Intelligence (sur l'iPhone) choisit le format, le nom de la séance, l'explication
// et les mouvements à éviter ; l'app construit la séance et calcule les cibles (generator.js).
// Sans Apple Intelligence (Android, web, iPhone plus ancien) : le catalogue tire un format au hasard,
// en évitant les 5 derniers utilisés.
import { generateSession, FORMATS_GEN, MOODS } from './generator.js'
import { appleAI, appleAIWrite } from './native.js'
import { TONE_PROMPT } from './tone.js'

const KEY = 'hx-gen-recent'
export const recentFormats = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').slice(0, 5) } catch { return [] } }
export function rememberFormat(id) { try { localStorage.setItem(KEY, JSON.stringify([id, ...recentFormats().filter(x => x !== id)].slice(0, 5))) } catch {} }

const EXS = ['ski', 'row', 'airbike', 'wb', 'kbswing', 'goblet', 'farm', 'lunges', 'sbclean', 'push', 'pull', 'burpee', 'pushup', 'mountain', 'airsquat', 'jumplunge', 'plank', 'russian', 'hollow', 'run']

/** Demande au modèle de l'iPhone un choix (format, nom, pourquoi, exclusions) ; null si indisponible ou réponse inexploitable */
async function askModel(o, tone) {
  const ai = await appleAI(); if (!ai || !ai.available) return null
  const n = (o.people || []).length || 1
  const okF = Object.entries(FORMATS_GEN).filter(([, f]) => n >= f.minN).map(([k, f]) => `${k} (${f.label})`).join(', ')
  const instr = `Tu es un coach Hyrox et fitness. Tu choisis la séance d'un groupe. Réponds UNIQUEMENT par un objet JSON sur une ligne :
{"format":"<id>","name":"<nom court et accrocheur, 2 à 4 mots, en français>","why":"<2 phrases maximum, en français, tutoiement>","exclude":["<id de mouvement à éviter>"]}
Formats possibles : ${okF}. Mouvements (pour exclude) : ${EXS.join(', ')}.
Ne choisis pas un format de la liste « récents » sauf s'il n'y a pas d'autre choix. Respecte les douleurs et contraintes citées.` + (tone && tone !== 'classique' && TONE_PROMPT[tone] ? '\n' + TONE_PROMPT[tone] : '')
  const moods = (o.mood || []).map(m => (MOODS.find(x => x[0] === m) || [m, m])[1]).join(', ')
  const prompt = `Groupe : ${n} personne(s) (${(o.people || []).map(p => p.name + ' niveau ' + (p.level || 'moy')).join(', ')}). Durée : ${o.minutes} min. Objectif : ${o.goal}. Matériel : ${(o.equip || []).join(', ') || 'aucun'}.
Envie du jour : ${moods || 'aucune précision'}. Message au coach : ${(o.text || '').slice(0, 300) || 'aucun'}. Récents : ${(o.avoid || []).join(', ') || 'aucun'}.${o.race ? ' Prochaine course : ' + o.race + '.' : ''}`
  try {
    const txt = await appleAIWrite(instr, prompt)
    const m = (txt || '').match(/\{[\s\S]*\}/); if (!m) return null
    const j = JSON.parse(m[0])
    if (!FORMATS_GEN[j.format] || n < FORMATS_GEN[j.format].minN) return null
    return { force: j.format, name: typeof j.name === 'string' ? j.name.replace(/[«»"]/g, '').trim() : null, why: typeof j.why === 'string' ? j.why.trim() : null, exclude: Array.isArray(j.exclude) ? j.exclude.filter(x => EXS.includes(x)) : [] }
  } catch { return null }
}

/** o : options de generateSession (sans force) ; renvoie la séance + src : 'ai' | 'catalogue' */
export async function coachGenerate(o, tone) {
  const base = { ...o, avoid: o.avoid || recentFormats() }
  const c = await askModel(base, tone)
  const s = generateSession(c ? { ...base, force: c.force, name: c.name, why: c.why, exclude: [...(o.exclude || []), ...c.exclude] } : base)
  return { ...s, src: c ? 'ai' : 'catalogue' }
}
