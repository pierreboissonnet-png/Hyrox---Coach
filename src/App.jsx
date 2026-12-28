import React, { useEffect, useState, useCallback, useRef, createContext, useContext, Component } from 'react'
import { api, configured, isDemo } from './lib/api.js'
import { Icon, ToastHost, trackNav, HubCtx, AccountCtx, Sheet, List, Row } from './ui.jsx'
import { TrainSheet } from './pages/Train.jsx'
import { useTodayPlan } from './pages/Plan.jsx'
import { AuthPage, Onboarding, SetupPage, NewPassword } from './pages/Auth.jsx'
import Home from './pages/Home.jsx'
import Races, { RaceDetail } from './pages/Races.jsx'
import SoloPlanPage from './pages/SoloPlan.jsx'
import { Guide, guideSeen } from './pages/Guide.jsx'
import SearchPage from './pages/Search.jsx'
import { StatsPage } from './pages/Stats.jsx'
import { DrillsPage, DrillPage } from './pages/Drills.jsx'
import { Teams, TeamDetail, PlanEditor } from './pages/Teams.jsx'
import { Sessions, NewSession, Compare } from './pages/Sessions.jsx'
import SessionPage from './pages/Session.jsx'
import { NewCustom, TechniquePage } from './pages/Custom.jsx'
import Social from './pages/Social.jsx'
import { VersionsPage } from './pages/Versions.jsx'
import WakePage from './pages/Wake.jsx'
import GamesPage from './pages/Games.jsx'
import HealthImportPage from './pages/HealthImport.jsx'
import RaceDay from './pages/RaceDay.jsx'
import Board from './pages/Board.jsx'
import { GeneratorPage, CoachTonePage } from './pages/V2.jsx'
import { ChallengePage, AthletePage } from './pages/V2b.jsx'
import { Me, Nutrition, Supplements, Health, Profile, Settings, Import, HealthSync, GarminLink, StravaPage } from './pages/Me.jsx'
import { BugSheet, BugsPage, AnalysesPage } from './pages/Bugs.jsx'
import { AnalysisPage } from './pages/Analysis.jsx'
import { SuiviPage } from './pages/Suivi.jsx'
import { StretchPage } from './pages/Body.jsx'
import { Program } from './pages/Plan.jsx'
import { LevelPage } from './pages/Level.jsx'
import { logError, bugCtx, bugShot } from './lib/bugs.js'
import { isNative, setupNativeHealth, nativeHealthSyncNow } from './lib/native.js'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

// ---------- réglages d'affichage (propres à l'appareil) ----------
export function loadSettings() { try { return { glass: 0.55, theme: 'auto', ...JSON.parse(localStorage.getItem('hx-settings') || '{}') } } catch { return { glass: 0.55, theme: 'auto' } } }
export function applySettings(s) {
  const r = document.documentElement
  r.style.setProperty('--ga', s.glass)
  const dark = s.theme === 'dark' || (s.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  r.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#07080d' : '#e9eef9')
}

// Anciennes adresses (liens enregistrés, écrans pas encore mis à jour) → nouvelle navigation
const ALIAS = [[/^#\/seances(?=$|\?)/, '#/plan/historique'], [/^#\/courses(?=$|\?)/, '#/plan/courses'], [/^#\/moi\/programme/, '#/plan'], [/^#\/moi\/suivi/, '#/progres'],
  [/^#\/moi\/niveau/, '#/progres/niveau'], [/^#\/moi\/ateliers/, '#/progres/ateliers'], [/^#\/moi\/analyses/, '#/progres/analyses'], [/^#\/equipe\/([^/?]+)\/plan(?=$|\?)/, '#/equipe/$1?t=plan']]
/** iOS (app installée) : les éléments fixes peuvent rester décalés après un défilement ou un changement de hauteur de page.
 * Un changement minime de style les oblige à être repositionnés. */
function repaintFixed() { const r = document.documentElement; r.classList.add('hx-rp'); requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('hx-rp'))) }
if (typeof window !== 'undefined') {
  let tm = null; const later = () => { clearTimeout(tm); tm = setTimeout(repaintFixed, 120) }
  addEventListener('scrollend', repaintFixed, { passive: true }); addEventListener('touchend', later, { passive: true }); addEventListener('orientationchange', later)
  if (window.visualViewport) { visualViewport.addEventListener('resize', later); visualViewport.addEventListener('scroll', later) }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later() })
}
export function canon(h) { for (const [re, to] of ALIAS) if (re.test(h)) return h.replace(re, to); return h }
function useHash() {
  const [h, set] = useState(() => canon(location.hash || '#/'))
  useEffect(() => {
    // On remonte en haut AVANT d'afficher le nouvel écran (iPhone, app installée : changer la hauteur de la page en étant
    // défilé décalait les barres du haut et du bas), puis on force le recalcul de leur position
    const f = () => { const raw = location.hash || '#/', h = canon(raw); if (h !== raw) { location.replace(h); return } trackNav(h); window.scrollTo(0, 0); set(h); requestAnimationFrame(repaintFixed) }
    const raw = location.hash || '#/'; if (canon(raw) !== raw) location.replace(canon(raw)); else trackNav(raw)
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  return h
}

class Boundary extends Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) { logError('Rendu : ' + err.message, { stack: String(err.stack).slice(0, 900) + '\n' + String(info.componentStack).slice(0, 600) }) }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="page"><div className="card glass" style={{ marginTop: 40 }}>
      <h3>Oups, cet écran a planté</h3>
      <p className="muted">{this.state.err.message}</p>
      <div className="row-gap"><button className="btn" onClick={() => this.props.onReport()}>Signaler le bug</button><button className="btn tinted" onClick={() => { this.setState({ err: null }); location.hash = '#/' }}>Accueil</button></div>
    </div></div>
  }
}

// Barre du bas (version 2) : Accueil · Plan · + · Social · Moi ; Progrès et Stats sont dans Moi
const TABS = [['#/', 'home', 'Accueil', ['']], ['#/plan', 'cal', 'Plan', ['plan', 'course']], null, ['#/social', 'team', 'Social', ['social', 'equipe']], ['#/moi', 'user', 'Moi', ['moi', 'stats', 'progres']]]
const HUBS = {
  plan: { title: 'Plan', tabs: [['#/plan', 'Semaine'], ['#/plan/historique', 'Historique'], ['#/plan/courses', 'Courses']] },
  progres: { title: 'Progrès', tabs: [['#/progres', 'Suivi'], ['#/progres/niveau', 'Niveau'], ['#/progres/ateliers', 'Ateliers'], ['#/progres/analyses', 'Analyses']] },
}
/** « + » : séance du jour, nouvelle séance, activité déjà faite, pointer */
function PlusSheet({ onClose }) { const tp = useTodayPlan(); return <TrainSheet tp={tp} onClose={onClose} /> }
/** Feuille « Mon compte » ouverte par l'avatar */
function AccountSheet({ onClose, onGuide }) {
  const { profile } = useApp()
  const age = profile.birth_year ? new Date().getFullYear() - profile.birth_year : null
  return <Sheet title="Mon compte" onClose={onClose}>
    <div className="row-gap" style={{ margin: '0 4px 12px', flexWrap: 'nowrap' }}><span className="avatar-btn" style={{ width: 48, height: 48, display: 'grid', placeItems: 'center', fontSize: 19 }}>{(profile.display_name || '?').slice(0, 1).toUpperCase()}</span>
      <span><b>{profile.display_name}</b><div className="small muted">{[profile.sex === 'F' ? 'Femme' : profile.sex === 'M' ? 'Homme' : 'Autre', age && age + ' ans', profile.weight_kg && profile.weight_kg + ' kg'].filter(Boolean).join(' · ')}</div></span></div>
    <div onClick={e => { if (e.target.closest('a')) onClose() }}>
      <List>
        <Row icon="cal" color="#5e5ce6" title="Plan d’entraînement" sub="Semaine, historique des séances, courses" href="#/plan" />
      </List>
      <div style={{ height: 12 }} />
      <List>
        <Row icon="heart" color="#ff375f" title="Santé" sub={'Forme, douleurs, sommeil, poids, prises de sang' + (profile.sex === 'F' ? ', cycle' : '')} href="#/moi/sante" />
        <Row icon="leaf" color="#30d158" title="Nutrition" sub="Mon alimentation, besoins du jour, jour de course" href="#/moi/nutrition" />
        <Row icon="pill" color="#ff9f0a" title="Compléments" href="#/moi/complements" />
        <Row icon="leaf" color="#64d2ff" title="Étirements et mobilité" href="#/moi/etirements" />
      </List>
      <div style={{ height: 12 }} />
      <List>
        <Row icon="user" color="#8e8e93" title="Profil et zones cardio" href="#/moi/profil" />
        <Row icon="heart" color="#0a84ff" title="Synchro Santé (iPhone)" href="#/moi/sync" />
        <Row icon="upload" color="#0a84ff" title="Importer" sub="Chrono Hyrox Duo, cardio" href="#/moi/import" />
        <Row icon="gear" color="#8e8e93" title="Réglages" sub="Apparence, accords, coach IA" href="#/moi/reglages" />
        <Row icon="bug" color="#ff453a" title="Signalements" sub="Suivre les corrections" href="#/moi/bugs" />
        <Row icon="spark" color="#ff9f0a" title="Guide de l’app" sub="Revoir la présentation en une minute" onClick={onGuide} chev />
        <Row icon="bolt" color="#bf5af2" title="Mouvements" sub="Consignes de technique de chaque exercice" href="#/moi/technique" />
        <Row icon="undo" color="#8e8e93" title="Versions et nouveautés" href="#/moi/versions" />
        <Row icon="chev" color="#8e8e93" title="Tout le menu" href="#/moi" />
      </List>
    </div>
  </Sheet>
}

export default function App() {
  const hash = useHash()
  const [settings, setSettingsS] = useState(loadSettings)
  const [user, setUser] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [data, setData] = useState({ teams: [], races: [], sessions: [], loaded: false })
  const [bug, setBug] = useState(null), [sheet, setSheet] = useState(null)
  useEffect(() => setSheet(null), [hash])
  const busyBug = React.useRef(false)
  const openBug = useCallback(async () => {
    if (busyBug.current) return; busyBug.current = true
    const btns = [...document.querySelectorAll('[data-bug]')]; btns.forEach(b => b.classList.add('busy'))
    const ctx = bugCtx(), shot = await bugShot()   // capture prise au moment du clic, avant d'ouvrir la fenêtre
    btns.forEach(b => b.classList.remove('busy')); busyBug.current = false
    setBug({ ctx, shot })
  }, [])
  useEffect(() => { addEventListener('hx-bug', openBug); return () => removeEventListener('hx-bug', openBug) }, [openBug])

  // Badge « Powered by Netlify » (offre gratuite) : on décale la barre d'onglets s'il est présent
  useEffect(() => { const f = () => document.documentElement.classList.toggle('nl-badge', !!document.getElementById('nl-badge-frame')); f(); const o = new MutationObserver(f); o.observe(document.body, { childList: true }); return () => o.disconnect() }, [])
  useEffect(() => { applySettings(settings); try { localStorage.setItem('hx-settings', JSON.stringify(settings)) } catch {} }, [settings])
  useEffect(() => { const m = matchMedia('(prefers-color-scheme: dark)'); const f = () => applySettings(settings); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [settings])
  useEffect(() => {
    if (!configured && !isDemo()) return
    api.auth.user().then(setUser)
    return api.auth.onChange(u => setUser(u))
  }, [])
  const [profErr, setProfErr] = useState(null), [profTry, setProfTry] = useState(0)
  useEffect(() => {
    if (!user) { setProfile(null); return }
    setProfErr(null)
    ;(async () => {
      let p = await api.profiles.get(user.id)
      // Compte créé avant l'installation de la base : le profil manque, on le crée
      if (!p) p = await api.profiles.create(user.id, (user.user_metadata && user.user_metadata.display_name) || (user.email || '').split('@')[0])
      setProfile(p)
    })().catch(e => { logError('profil : ' + e.message); setProfErr(e.message) })
  }, [user && user.id, profTry])

  const reload = useCallback(async (what = ['teams', 'races', 'sessions']) => {
    const out = {}
    await Promise.all(what.map(async k => { out[k] = await api[k].list() }))
    setData(d => ({ ...d, ...out, loaded: true }))
  }, [])
  useEffect(() => { if (user && profile) reload().catch(e => logError(e.message)) }, [user && user.id, !!profile])
  // App iPhone : synchro Santé automatique (le module natif prend ensuite le relais, même app fermée)
  useEffect(() => { if (isNative() && profile && profile.consent_health) setupNativeHealth(profile).then(() => refreshAll()).catch(e => logError('santé native : ' + e.message)) }, [profile && profile.id, profile && profile.consent_health])
  // Retour au premier plan (et toutes les 15 min app ouverte) : synchro Santé de l'iPhone, puis données de l'app rechargées,
  // sans avoir à fermer et rouvrir l'app (FC au repos, sommeil, séances du coéquipier…)
  const lastRefresh = useRef(0)
  const refreshAll = useCallback(async () => {
    lastRefresh.current = Date.now()
    try { await reload() } catch {}
    window.dispatchEvent(new Event('hx-refresh'))
  }, [reload])
  useEffect(() => {
    if (!user || !profile) return
    const native = isNative() && profile.consent_health
    async function go() {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh.current < 30e3) return
      lastRefresh.current = Date.now()
      if (native) { try { await Promise.race([nativeHealthSyncNow(), new Promise(r => setTimeout(r, 25e3))]) } catch (e) { logError('santé native : ' + e.message) } }
      refreshAll()
    }
    document.addEventListener('visibilitychange', go)
    const iv = setInterval(go, 15 * 60e3)
    return () => { document.removeEventListener('visibilitychange', go); clearInterval(iv) }
  }, [user && user.id, !!profile, profile && profile.consent_health])

  // Premier démarrage (profil rempli) : guide de l'app, une seule fois par appareil
  const ready = !!(user && profile && profile.sex && profile.birth_year && profile.weight_kg)
  useEffect(() => { if (ready && !guideSeen()) setSheet(x => x || 'guide') }, [ready])
  if (!configured && !isDemo()) return <SetupPage />
  if (user === undefined) return <div className="auth"><img className="logo" src="/icon.svg" alt="" /></div>
  if (hash.startsWith('#/nouveau-mot-de-passe') && user) return <ToastHost><NewPassword /></ToastHost>
  if (!user) return <ToastHost><AuthPage /></ToastHost>
  if (profErr) return <div className="auth"><img className="logo" src="/icon.svg" alt="" />
    <h1>Connexion impossible</h1>
    <p className="lead">Le profil n’a pas pu être chargé depuis la base de données.</p>
    <div className="note mono small">{profErr}</div>
    <p className="small muted">Le plus souvent, le script <b>supabase/schema.sql</b> n’a pas été exécuté entièrement dans Supabase (SQL Editor › New query › coller tout le fichier › Run).</p>
    <button className="btn block" onClick={() => setProfTry(n => n + 1)}>Réessayer</button>
    <button className="btn glass block" style={{ marginTop: 10 }} onClick={() => api.auth.signOut()}>Se déconnecter</button>
  </div>
  if (!profile) return <div className="auth"><img className="logo" src="/icon.svg" alt="" /><p className="center muted">Chargement…</p></div>
  if (!profile.sex || !profile.birth_year || !profile.weight_kg) return <ToastHost><Onboarding profile={profile} onDone={setProfile} /></ToastHost>

  const ctx = { user, profile, setProfile, ...data, reload, settings, setSettings: p => setSettingsS(s => ({ ...s, ...p })), openBug }
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean)
  const [a, b, c] = parts
  let page
  if (!a) page = <Home />
  else if (a === 'stats') page = <StatsPage />
  else if (a === 'plan' && !b) page = <Program />
  else if (a === 'plan' && b === 'historique') page = <Sessions />
  else if (a === 'plan' && b === 'courses') page = <Races />
  else if (a === 'plan' && b === 'solo') page = <SoloPlanPage />
  else if (a === 'progres' && !b) page = <SuiviPage />
  else if (a === 'progres' && b === 'niveau') page = <LevelPage />
  else if (a === 'progres' && b === 'ateliers' && c) page = <DrillPage st={c} />
  else if (a === 'progres' && b === 'ateliers') page = <DrillsPage />
  else if (a === 'progres' && b === 'analyses') page = <AnalysesPage />
  else if (a === 'social' && b === 'classements') page = <Board />
  else if (a === 'course' && b && c === 'jour') page = <RaceDay id={b} />
  else if (a === 'course' && b) page = <RaceDetail id={b} />
  else if (a === 'recherche') page = <SearchPage />
  else if (a === 'social' && b === 'defi' && c) page = <ChallengePage id={c} />
  else if (a === 'social' && b === 'athlete' && c) page = <AthletePage id={c} />
  else if (a === 'social') page = <Social />
  else if (a === 'equipe' && !b) page = <Teams />
  else if (a === 'equipe' && c === 'plan') page = <PlanEditor id={b} />
  else if (a === 'equipe') page = <TeamDetail id={b} />
  else if (a === 'seance' && b === 'nouvelle') page = <NewSession />
  else if (a === 'seance' && b === 'specifique') page = <NewCustom />
  else if (a === 'seance' && b === 'generer') page = <GeneratorPage />
  else if (a === 'seance' && b === 'jeu') page = <GamesPage />
  else if (a === 'seance') page = <SessionPage id={b} tab={c} />
  else if (a === 'comparer') page = <Compare />
  else if (a === 'moi' && !b) page = <Me />
  else if (a === 'moi') page = { programme: <Program />, nutrition: <Nutrition />, complements: <Supplements />, sante: <Health />, profil: <Profile />, reglages: <Settings />, sync: <HealthSync />, garmin: <GarminLink />, strava: <StravaPage />, import: <Import />, bugs: <BugsPage />, analyses: <AnalysesPage />, analyse: <AnalysisPage />, suivi: <SuiviPage />, ateliers: <DrillsPage />, etirements: <StretchPage />, niveau: <LevelPage />, versions: <VersionsPage />, coach: <CoachTonePage />, reveil: <WakePage />, 'import-sante': <HealthImportPage />, technique: <TechniquePage /> }[b] || <Me />
  else page = <Home />
  const hubCur = '#/' + [a, b].filter(Boolean).join('/')
  const hub = HUBS[a] && !c && HUBS[a].tabs.some(([h]) => h === hubCur) ? { ...HUBS[a], cur: hubCur } : null
  const acc = { initial: (profile.display_name || '?').slice(0, 1).toUpperCase(), open: () => setSheet('account') }

  return <Ctx.Provider value={ctx}><ToastHost>
    <AccountCtx.Provider value={acc}><HubCtx.Provider value={hub}><Boundary key={hash} onReport={openBug}>{page}</Boundary></HubCtx.Provider></AccountCtx.Provider>
    <nav className="tabbar glass" aria-label="Navigation">
      {TABS.map((T, k) => { if (!T) return <button key="plus" className="plus-btn" onClick={() => setSheet('plus')} aria-label="Nouvelle séance"><Icon name="plus" stroke={2.6} /></button>
        const [h, i, l, roots] = T; return <a key={h} href={h} aria-current={roots.includes(a || '') ? 'page' : undefined}><Icon name={i} />{l}</a> })}
    </nav>
    {sheet === 'plus' && <PlusSheet onClose={() => setSheet(null)} />}
    {sheet === 'account' && <AccountSheet onClose={() => setSheet(null)} onGuide={() => setSheet('guide')} />}
    {sheet === 'guide' && <Guide onClose={() => setSheet(null)} />}
    {bug && <BugSheet {...bug} onClose={() => setBug(null)} />}
  </ToastHost></Ctx.Provider>
}
