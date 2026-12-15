import React, { useEffect, useState } from 'react'
import { api } from '../lib/api.js'

/** Retour de la page d'autorisation Strava (?strava=1&code=…&state=…).
 *  Souvent ouvert dans Safari/Chrome, hors de l'app et sans session : la liaison se fait grâce au « state ». */
export default function StravaReturn({ q }) {
  const [st, setSt] = useState({ busy: true })
  useEffect(() => {
    if (q.error || !q.code) { setSt({ err: 'Liaison annulée sur Strava. Recommencez depuis l’app : Moi › Strava.' }); return }
    api.strava.call({ op: 'connect', code: q.code, scope: q.scope, state: q.state })
      .then(r => setSt({ ok: true, name: r.athlete_name }))
      .catch(e => setSt({ err: e.message }))
  }, [])
  const box = { maxWidth: 420, margin: '18vh auto 0', padding: 24, textAlign: 'center', fontFamily: '-apple-system, system-ui, sans-serif' }
  return <div style={box} className="glass card">
    <div style={{ fontSize: 44, color: '#fc4c02' }}>{st.busy ? '…' : st.ok ? '✓' : '!'}</div>
    <h2 style={{ margin: '6px 0' }}>{st.busy ? 'Liaison avec Strava…' : st.ok ? 'Strava relié' : 'Liaison impossible'}</h2>
    {st.ok && <p>{st.name ? <b>{st.name}</b> : null}{st.name ? ' · ' : ''}vous pouvez fermer cette page et <b>revenir dans l’app Hyrox Coach</b>.</p>}
    {st.ok && <p className="small muted">Pour envoyer une séance : ouvrez-la une fois terminée › onglet Analyse › Exporter vers Strava.</p>}
    {st.err && <p>{st.err}</p>}
    {!st.busy && <a className="btn block" style={{ marginTop: 12 }} href="/#/moi/strava">Ouvrir Hyrox Coach</a>}
  </div>
}
