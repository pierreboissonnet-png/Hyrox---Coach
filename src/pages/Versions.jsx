import React from 'react'
import { Page, List } from '../ui.jsx'
import { CHANGELOG } from '../lib/changelog.js'
import { APP_VERSION } from '../lib/bugs.js'
import { frDate } from '../lib/hyrox.js'

/** Moi › Versions et nouveautés */
export function VersionsPage() {
  return <Page back="#/moi" title="Versions" subtitle={'Version installée : ' + APP_VERSION}>
    {CHANGELOG.map(c => <div key={c.v} style={{ marginBottom: 14 }}>
      <h2 className="sec">{c.v} · {c.t} {c.d && <span className="muted" style={{ fontWeight: 400 }}>· {frDate(c.d)}</span>}</h2>
      <List><div className="row stack" style={{ display: 'block' }}><ul style={{ margin: 0, paddingLeft: 18 }}>{c.items.map((x, i) => <li key={i} className="small" style={{ margin: '4px 0' }}>{x}</li>)}</ul></div></List>
    </div>)}
  </Page>
}
