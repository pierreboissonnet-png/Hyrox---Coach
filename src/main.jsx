import React, { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App, { applySettings, loadSettings } from './App.jsx'
import { installCapture } from './lib/bugs.js'
import './styles.css'

installCapture()
// Retour de l'autorisation Strava (?strava=1&code=…&state=…) : page autonome (marche sans session,
// p. ex. dans Safari après « Relier Strava » depuis l'app) ; sans state : code gardé pour la page Moi › Strava
let stravaReturn = null
{
  const q = new URLSearchParams(location.search)
  if (q.get('strava')) {
    const p = { code: q.get('code'), scope: q.get('scope'), error: q.get('error'), state: q.get('state') }
    if (p.state) stravaReturn = p
    else try { sessionStorage.setItem('hx-strava-code', JSON.stringify(p)) } catch {}
    history.replaceState(null, '', location.pathname + '#/moi/strava')
  }
}
const StravaReturn = lazy(() => import('./pages/StravaReturn.jsx'))
applySettings(loadSettings())
// Mode spectateur : #/suivre/<jeton> s'ouvre sans compte, hors de l'app
const Spectate = lazy(() => import('./pages/Spectate.jsx'))
const specToken = () => { const m = location.hash.match(/^#\/suivre\/([A-Za-z0-9]{16,64})/); return m ? m[1] : null }
function Root() {
  const [tok, setTok] = useState(specToken)
  useEffect(() => { const f = () => setTok(specToken()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (stravaReturn) return <Suspense fallback={null}><StravaReturn q={stravaReturn} /></Suspense>
  return tok ? <Suspense fallback={null}><Spectate token={tok} /></Suspense> : <App />
}
createRoot(document.getElementById('root')).render(<Root />)
