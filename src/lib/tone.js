// Ton du coach (version 2) : choisi par l'athlète, de « bienveillant » à « sergent-chef ».
// Utilisé par le coach vocal (chrono), l'analyse des séances (coach intégré et Claude) et la montre.
// Garde-fous, quel que soit le ton : jamais de remarque sur le physique, le poids, la santé, l'origine, le genre
// ou la vie privée ; douleur, malaise ou séance arrêtée → retour au ton classique.

export const TONES = [
  { id: 'bienveillant', label: 'Bienveillant', sample: '« Petit retard, rien de grave. Relâche les épaules, tu reprends ton allure. »' },
  { id: 'classique', label: 'Classique', sample: '« 12 secondes de retard. Allure cible 4:50, tu es à 5:05. »' },
  { id: 'motivant', label: 'Motivant', sample: '« Allez, 12 secondes, ça se reprend ! Accélère jusqu’au virage. »' },
  { id: 'exigeant', label: 'Exigeant', sample: '« 12 secondes perdues. Ce n’est pas le plan. Remets du rythme, maintenant. »' },
  { id: 'sergent', label: 'Sergent-chef', sample: '« Douze secondes ! Tu te promènes ? Ta grand-mère court plus vite avec son caddie. Lève les genoux, soldat ! »' },
]
export const toneOf = p => (p && TONES.some(t => t.id === p.coach_tone) ? p.coach_tone : 'classique')

/** Consigne de ton pour Claude (fonction coach) */
export const TONE_PROMPT = {
  bienveillant: 'Ton bienveillant et rassurant, tutoiement : souligne les progrès, formule les points à travailler avec douceur.',
  classique: 'Ton neutre et factuel.',
  motivant: 'Ton motivant et énergique, tutoiement, phrases courtes.',
  exigeant: 'Ton exigeant et direct, tutoiement : pas de compliment gratuit, chaque écart au plan est relevé sans détour.',
  sergent: 'Ton de sergent-chef militaire, choisi par l’athlète pour être poussé : tutoiement, phrases courtes et cinglantes, sarcasme sur les temps et le manque d’engagement. Limites strictes : jamais de remarque sur le physique, le poids, la santé, l’origine, le genre ou la vie privée, jamais d’insulte grossière ; si une douleur, une blessure ou une donnée de santé anormale apparaît, reviens au ton classique pour ce point.',
}

const pick = (L, seed) => L[Math.abs(Math.round(seed || 0)) % L.length]
const s = n => Math.round(Math.abs(n))

/** Phrase sur l'écart au plan (sec > 0 : retard) */
export function gapLine(tone, sec, seed) {
  const n = s(sec)
  if (n < 3) return { bienveillant: 'Pile dans le plan, continue comme ça.', classique: 'Dans le plan.', motivant: 'Pile dans le plan, garde ce rythme !', exigeant: 'Dans le plan. Tiens-le.', sergent: pick(['Dans le plan. Ne te repose pas dessus, soldat.', 'Correct. Personne ne t’a dit d’arrêter.'], seed) }[tone] || 'Dans le plan.'
  if (sec < 0) return {
    bienveillant: `${n} secondes d’avance, très bien. Garde de l’énergie pour la suite.`,
    classique: `${n} secondes d’avance.`,
    motivant: `${n} secondes d’avance, superbe ! On continue !`,
    exigeant: `${n} secondes d’avance. Ne relâche pas.`,
    sergent: pick([`${n} secondes d’avance. Ne prends pas la grosse tête, soldat.`, `${n} secondes d’avance. Bien. Maintenant tu tiens.`], seed),
  }[tone] || `${n} secondes d’avance.`
  return {
    bienveillant: `${n} secondes de retard, rien de grave. Relâche les épaules et reprends ton allure.`,
    classique: `${n} secondes de retard.`,
    motivant: `Allez, ${n} secondes, ça se reprend ! Accélère !`,
    exigeant: `${n} secondes perdues. Ce n’est pas le plan. Remets du rythme, maintenant.`,
    sergent: pick([`${n} secondes ! Tu te promènes ? Ta grand-mère court plus vite avec son caddie. Lève les genoux, soldat !`,
      `${n} secondes de retard. C’est une sortie touristique ? Accélère !`,
      `${n} secondes ! Je ne t’ai pas entendu souffler. Plus vite !`], seed),
  }[tone] || `${n} secondes de retard.`
}
/** Annonce d'une nouvelle étape (titre de l'écran montre et objectif) */
export function stepLine(tone, title, objSec) {
  const o = objSec ? ', objectif ' + spoken(objSec) : ''
  const t = String(title || '').replace(/ · /g, ', ')
  return { sergent: t + o + '. En avant !', motivant: t + o + '. Allez !', exigeant: t + o + '.', bienveillant: t + o + '. À ton rythme.' }[tone] || t + o + '.'
}
export function changeLine(tone, who) {
  return { sergent: 'Changement ! ' + (who ? who + ', ' : '') + 'bouge-toi !', motivant: 'Changement ! ' + (who ? 'À ' + who + ' !' : ''), bienveillant: 'Changement de relais' + (who ? ', à ' + who : '') + '.' }[tone] || 'Changement' + (who ? ', à ' + who : '') + '.'
}
/** Durée lisible à l'oral : 4 min 20 */
export function spoken(sec) {
  const t = Math.round(sec), m = Math.floor(t / 60), x = t % 60
  return m ? m + (m > 1 ? ' minutes' : ' minute') + (x ? ' ' + x : '') : x + ' secondes'
}
/** Introduction de l'analyse du coach intégré, selon le ton et l'écart total (sec > 0 : retard) */
export function analysisIntro(tone, sec) {
  if (sec == null || tone === 'classique') return null
  return gapLine(tone, sec, sec).replace('Accélère !', 'Au travail pour la prochaine.').replace('Lève les genoux, soldat !', 'On reprend ça à la prochaine séance, soldat.')
}

// ---------- synthèse vocale (téléphone : sortie audio vers les AirPods) ----------
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window
export function say(text) {
  if (!canSpeak() || !text) return
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.05
    const v = speechSynthesis.getVoices().find(x => /^fr/i.test(x.lang)); if (v) u.voice = v
    speechSynthesis.speak(u)
  } catch {}
}
