// Moi › Importer › App Santé (version 2.4) : entraînements enregistrés sur l'iPhone ou la montre hors de l'app,
// proposés un par un. On coche ceux à ajouter ; les non cochés peuvent être écartés pour de bon.
import React, { useMemo, useState } from 'react'
import { useApp } from '../App.jsx'
import { api } from '../lib/api.js'
import { Page, List, Icon, useToast, useLoad } from '../ui.jsx'
import { fmt } from '../lib/hyrox.js'
import { EX } from '../lib/custom.js'
import { hkSession } from '../lib/activity.js'

const box = on => ({ width: 26, height: 26, borderRadius: 13, flex: 'none', display: 'grid', placeItems: 'center', border: on ? 0 : '2px solid rgba(120,120,128,.45)', background: on ? 'var(--accent)' : 'transparent', color: '#fff' })
const dayTxt = (iso, a) => { const d = new Date(a || iso); return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + (a ? ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '') }

export function useHkPending() { return useLoad(() => api.journal.list('hk-pending'), []) }

export default function HealthImportPage() {
  const { user, reload } = useApp(), toast = useToast()
  const L = useHkPending(), rows = useMemo(() => (L.data || []).slice().sort((x, y) => ((y.data || {}).a || 0) - ((x.data || {}).a || 0)), [L.data])
  const [sel, setSel] = useState(() => new Set()), [busy, setBusy] = useState(false)
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const all = rows.length > 0 && rows.every(r => sel.has(r.id))
  async function importSel() {
    setBusy(true); let n = 0
    try {
      for (const r of rows.filter(r => sel.has(r.id))) { await api.sessions.save(hkSession({ ...r.data, day: r.day }, user.id)); await api.journal.remove(r.id); n++ }
      toast(n + ' entraînement' + (n > 1 ? 's ajoutés' : ' ajouté')); setSel(new Set()); L.reload(); reload(['sessions']).catch(() => {})
    } catch (e) { toast(e.message || 'Erreur') } finally { setBusy(false) }
  }
  async function dropRest() {
    const rest = rows.filter(r => !sel.has(r.id)); if (!rest.length) return
    if (!confirm(rest.length + ' entraînement(s) ne seront plus proposés. Continuer ?')) return
    setBusy(true)
    try { for (const r of rest) await api.journal.update(r.id, { kind: 'hk-ignore' }); toast('Écartés'); L.reload() } catch (e) { toast(e.message || 'Erreur') } finally { setBusy(false) }
  }
  const nSel = rows.filter(r => sel.has(r.id)).length
  return <Page back="#/moi/import" title="App Santé" subtitle="Entraînements faits avec la montre ou une autre app, pas encore dans Hyrox Coach. Cochez ceux à ajouter.">
    {L.loading ? <p className="foot">Chargement…</p> : !rows.length ? <div className="glass card small">Aucun entraînement à importer. Ils apparaissent ici après la synchronisation avec l’app Santé (Moi › Synchro Santé), sauf ceux déjà suivis dans l’app.</div> : <>
      <div className="row-gap" style={{ margin: '0 4px 8px' }}><span className="small muted" style={{ flex: 1 }}>{rows.length} à trier · {nSel} coché{nSel > 1 ? 's' : ''}</span>
        <button className="btn plain small" onClick={() => setSel(all ? new Set() : new Set(rows.map(r => r.id)))}>{all ? 'Tout décocher' : 'Tout cocher'}</button></div>
      <List>{rows.map(r => { const d = r.data || {}, on = sel.has(r.id), ex = EX[d.ex]
        return <button key={r.id} className="row" role="checkbox" aria-checked={on} onClick={() => toggle(r.id)} style={{ width: '100%', textAlign: 'left', gap: 12, background: 'none', border: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
          <span style={box(on)}>{on && <Icon name="check" size={16} stroke={3} />}</span>
          <span className="label"><span className="t">{d.name || (ex && ex.label) || 'Entraînement'}</span>
            <span className="s">{dayTxt(r.day, d.a)} · {fmt(d.dur || 0)}{d.km ? ' · ' + (Math.round(d.km * 100) / 100).toString().replace('.', ',') + ' km' : ''}{d.kcal ? ' · ' + d.kcal + ' kcal' : ''}{d.hr ? ' · ' + d.hr + ' bpm' : ''}</span></span>
        </button> })}</List>
      <button className="btn block" style={{ marginTop: 12 }} disabled={busy || !nSel} onClick={importSel}><Icon name="plus" size={18} />{busy ? '…' : nSel ? 'Ajouter ' + nSel + ' entraînement' + (nSel > 1 ? 's' : '') : 'Cochez les entraînements à ajouter'}</button>
      {nSel < rows.length && <button className="btn glass block" style={{ marginTop: 8 }} disabled={busy} onClick={dropRest}>Ne plus proposer les {rows.length - nSel} non coché{rows.length - nSel > 1 ? 's' : ''}</button>}
      <p className="foot">Les entraînements ajoutés comptent dans votre charge et vos statistiques. Supprimer plus tard une séance importée ne la fera pas réapparaître ici.</p>
    </>}
  </Page>
}
