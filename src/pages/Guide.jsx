// Guide de l'app : affiché au premier démarrage, et à revoir depuis le menu Mon compte (« Guide de l'app »).
import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui.jsx'
import { isNative, isAndroid } from '../lib/native.js'

const KEY = 'hx-guide-seen'
export const guideSeen = () => { try { return !!localStorage.getItem(KEY) } catch { return true } }
const markSeen = () => { try { localStorage.setItem(KEY, new Date().toISOString()) } catch {} }

const STEPS = (native, android) => [
  { icon: 'flag', color: '#ff9f0a', title: 'Bienvenue dans Hyrox Coach', text: 'Votre préparation Hyrox au même endroit : un programme qui s’adapte, un chrono pour pointer vos séances (seul ou en duo), et des analyses pour savoir où progresser.', tip: 'Ce guide dure une minute. Vous pourrez le revoir dans le menu de votre avatar, en haut à droite.' },
  { icon: 'home', color: '#0a84ff', title: 'Accueil', text: 'Votre prochaine course avec son compte à rebours, la séance du jour, votre forme en un geste (de « Épuisé » à « En forme »), la prochaine course et votre semaine. Le programme s’adapte à votre forme, votre sommeil et vos douleurs.', tip: 'Touchez la séance du jour pour la lancer ou la marquer comme faite.' },
  { icon: 'plus', color: '#0a84ff', title: 'Le bouton +', text: 'Créez une séance personnalisée (renfo, circuits, EMOM, course…), choisissez dans la bibliothèque, lancez un format Hyrox en solo ou en duo, ou ajoutez une activité déjà faite (footing, vélo…).', tip: 'Une activité en plus du plan compte dans votre charge et votre progression.' },
  { icon: 'timer', color: '#30d158', title: 'Le chrono', text: 'Pendant la séance, un bouton par action : départ, relais, fin d’atelier, Rox. Les temps arrivent en direct sur le téléphone de votre partenaire. Des bips annoncent la fin de chaque relais.', tip: 'Quelqu’un d’autre peut pointer pour vous : touchez « Pointage » et partagez le code de la séance.' },
  { icon: 'cal', color: '#5e5ce6', title: 'Plan et courses', text: 'L’onglet Plan : le programme semaine par semaine jusqu’à votre course, l’historique de vos séances, et vos courses (solo ou duo) avec leur plan de course.', tip: 'En solo, réglez vos objectifs dans Plan › Courses › Mon plan de course solo.' },
  { icon: 'chart', color: '#bf5af2', title: 'Progrès et Stats (onglet Moi)', text: 'Progrès : suivi semaine après semaine, votre niveau estimé, des fiches et séances ciblées par atelier, et les analyses du coach. Stats : un tableau de bord que vous composez vous-même.', tip: 'Dans Stats, touchez « Personnaliser » pour choisir vos chiffres et graphiques.' },
  { icon: 'team', color: '#ff375f', title: 'Social : duo et amis', text: 'Dans Social, invitez votre partenaire avec le code du duo et ajoutez vos amis avec leur code ami. En duo, vous partagez le plan de course (qui fait quoi à chaque atelier), les objectifs de chacun et la progression du duo.', tip: 'Le plan de course sert au chrono : il indique qui part et l’objectif de chaque relais.' },
  android
    ? { icon: 'heart', color: '#ff375f', title: 'Santé (Health Connect)', text: 'L’app lit Health Connect toute seule : sommeil, FC au repos, VFC, poids, entraînements de votre montre (Samsung, Garmin, Fitbit…). Activez-la dans le menu › Synchro Santé.', tip: 'Dans votre appli santé (Samsung Health, Garmin Connect…), autorisez l’écriture vers Health Connect.' }
    : native
    ? { icon: 'heart', color: '#ff375f', title: 'Santé et Apple Watch', text: 'L’app lit l’app Santé toute seule : sommeil, FC au repos, VFC, poids, entraînements. Sur la montre, ouvrez Hyrox, choisissez la séance : vous suivez le chrono, pointez les relais et votre FC s’affiche chez le pointeur.', tip: 'Sur Apple Watch Ultra, réglez le bouton Action sur « Relais suivant » (Réglages › Bouton Action › Raccourci).' }
    : { icon: 'heart', color: '#ff375f', title: 'Santé', text: 'Renseignez votre forme, vos douleurs, votre sommeil et votre poids, ou synchronisez l’app Santé de l’iPhone (menu › Synchro Santé). Le programme en tient compte.', tip: 'Vos données de santé restent privées : votre partenaire ne les voit pas.' },
  { icon: 'bug', color: '#ff453a', title: 'Un souci, une idée ?', text: 'Touchez l’icône en forme d’insecte, en haut de chaque écran, pour signaler un problème ou proposer une amélioration. Vous suivez ensuite sa correction dans le menu › Signalements.', tip: 'Une capture de l’écran est jointe automatiquement si vous le souhaitez.' },
]

export function Guide({ onClose }) {
  const L = STEPS(isNative(), isAndroid())
  const [i, setI] = useState(0)
  const x0 = useRef(null)
  const last = i === L.length - 1
  const close = () => { markSeen(); onClose() }
  useEffect(() => { const f = e => { if (e.key === 'ArrowRight') setI(k => Math.min(L.length - 1, k + 1)); if (e.key === 'ArrowLeft') setI(k => Math.max(0, k - 1)); if (e.key === 'Escape') close() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const s = L[i]
  return <div className="backdrop guide-bg" role="dialog" aria-modal="true" aria-label="Guide de l’app">
    <div className="sheet guide" onTouchStart={e => { x0.current = e.touches[0].clientX }} onTouchEnd={e => { if (x0.current == null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (dx < -50) setI(k => Math.min(L.length - 1, k + 1)); if (dx > 50) setI(k => Math.max(0, k - 1)) }}>
      <div className="row-gap" style={{ marginBottom: 6 }}><span className="small muted">{i + 1} / {L.length}</span><span className="spacer" /><button className="btn plain small" onClick={close}>{last ? 'Fermer' : 'Passer'}</button></div>
      <div key={i} className="guide-step">
        <span className="guide-ico" style={{ background: s.color }}><Icon name={s.icon} size={34} stroke={2} /></span>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
        {s.tip && <p className="guide-tip"><Icon name="spark" size={15} /> {s.tip}</p>}
      </div>
      <div className="guide-dots" aria-hidden="true">{L.map((_, k) => <i key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} />)}</div>
      <div className="row-gap" style={{ flexWrap: 'nowrap' }}>
        {i > 0 && <button className="btn glass" style={{ flex: 1 }} onClick={() => setI(i - 1)}>Précédent</button>}
        <button className="btn" style={{ flex: 2 }} onClick={() => last ? close() : setI(i + 1)}>{last ? 'C’est parti' : 'Suivant'}</button>
      </div>
    </div>
  </div>
}
