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

/**
 * Phrase du réveil (version 2.2), dite après le clairon ou le son doux.
 * c : { session: 'Seuil course' | null, min, rest (jour de repos), race: 'Hyrox Toulouse', days (J-X), soft (nuit courte ou fatigue) }
 * soft : même en sergent-chef, une version douce (garde-fou).
 */
export function wakeLine(tone, c = {}, seed = 0) {
  const ses = c.rest ? null : c.session ? c.session + (c.min ? ', ' + c.min + ' minutes' : '') : null
  const race = c.race && c.days != null && c.days >= 0 ? (c.days === 0 ? 'C’est le jour J : ' + c.race + '.' : 'J-' + c.days + ' avant ' + c.race + '.') : ''
  if (c.soft) return [`Bonjour. Nuit un peu courte : on y va en douceur aujourd’hui.`, ses ? `Au programme : ${ses}, à tes sensations.` : 'Prends le temps de bien démarrer.', race].filter(Boolean).join(' ')
  const T = {
    bienveillant: [`Bonjour ! Bien dormi ? ${ses ? 'Aujourd’hui : ' + ses + '.' : 'Journée de récupération.'}`, `Bonjour, c’est l’heure. ${ses ? ses + ' t’attend, tranquillement.' : 'Profite de ta journée de repos.'}`],
    classique: [`Il est l’heure. ${ses ? 'Séance du jour : ' + ses + '.' : 'Jour de repos.'}`],
    motivant: [`Debout, champion ! ${ses ? ses + ' aujourd’hui, on va tout donner !' : 'Repos aujourd’hui, mais on reste en mouvement !'}`, `Allez, on se lève ! ${ses ? ses + ' t’attend, c’est parti !' : 'Récupère bien, demain on attaque !'}`],
    exigeant: [`Debout. ${ses ? ses + ' au programme. Pas de négociation.' : 'Repos, mais couché tôt ce soir.'}`, `On se lève. ${ses ? ses + '. Le plan ne se fera pas tout seul.' : 'Récupération active, pas canapé.'}`],
    sergent: [`Debout, feignasse ! ${ses ? 'Tu as ' + ses + ' qui t’attend.' : 'Jour de repos, mais tu fais ton lit, soldat.'}`,
      `Debout là-dedans ! ${ses ? ses + ' au programme. Le matelas ne t’emmènera pas sur le podium.' : 'Repos aujourd’hui. Ne t’y habitue pas.'}`,
      `Garde-à-vous, soldat ! ${ses ? ses + '. Tu as dix minutes pour être en tenue.' : 'Pas d’entraînement aujourd’hui, mais on se lève quand même.'}`],
  }
  return [pick(T[tone] || T.classique, seed), race].filter(Boolean).join(' ')
}

/** Phrase quand le plan a adapté la séance du jour (nuit courte, fatigue, FC au repos) */
export function adaptLine(tone, was, now, seed = 0) {
  const T = {
    bienveillant: `Ton corps a besoin de récupérer : on remplace ${was} par ${now}. La qualité compte plus que le volume.`,
    classique: `${was} remplacé par ${now} pour tenir compte de ta récupération.`,
    motivant: `On garde l’énergie pour la suite : ${now} aujourd’hui au lieu de ${was}. Tu reviendras plus fort !`,
    exigeant: `Récupération insuffisante : ${now} à la place de ${was}. Et ce soir, couché tôt.`,
    sergent: pick([`Tu as dormi comme un bleu, alors ${now} au lieu de ${was}. Ce soir, extinction des feux à 22 h, soldat.`, `Récupération en vrac : ${now} aujourd’hui. ${was} attendra que tu sois en état.`], seed),
  }
  return T[tone] || T.classique
}
