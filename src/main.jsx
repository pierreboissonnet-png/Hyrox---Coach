import React, { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App, { applySettings, loadSettings } from './App.jsx'
import { installCapture } from './lib/bugs.js'
import './styles.css'

installCapture()
applySettings(loadSettings())
// Mode spectateur : #/suivre/<jeton> s'ouvre sans compte, hors de l'app
const Spectate = lazy(() => import('./pages/Spectate.jsx'))
const specToken = () => { const m = location.hash.match(/^#\/suivre\/([A-Za-z0-9]{16,64})/); return m ? m[1] : null }
function Root() {
  const [tok, setTok] = useState(specToken)
  useEffect(() => { const f = () => setTok(specToken()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return tok ? <Suspense fallback={null}><Spectate token={tok} /></Suspense> : <App />
}
createRoot(document.getElementById('root')).render(<Root />)
