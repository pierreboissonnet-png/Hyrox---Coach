// Séance ludique (version 2.3) : cartes virtuelles, dés et roue aléatoire, pour le groupe ou chacun son tour
import React, { useEffect, useRef, useState } from 'react'
import { Page, Sec, List, useToast } from '../ui.jsx'
import { BEEP, unlockAudio } from '../lib/beep.js'
import { fmt } from '../lib/hyrox.js'
import {
  SUITS, newDeck, cardTask, cardName, DEFAULT_MOVES, DEFAULT_FACES, DEFAULT_WHEEL, rollDie, diceTask, spinWheel, wheelAngle,
  tally, turnOf, loadGameCfg, unitOf, JOKER_DEFAULT,
} from '../lib/games.js'

const SKEY = 'hx-games-state'
const COLORS = ['#0a84ff', '#e0662a', '#1f9d4d', '#11151c', '#5e5ce6', '#bf5af2', '#ff9f0a', '#8e8e93', '#ff375f', '#30b0c7']
const red = s => SUITS[s] && SUITS[s][2]
const hero = { background: '#11151c', color: '#fff', borderRadius: 18, padding: '12px 14px', textAlign: 'center' }
const bigBtn = { flex: 2, minHeight: 54, border: 0, borderRadius: 16, background: 'var(--accent)', color: '#fff', font: 'inherit', fontSize: 18, fontWeight: 800, cursor: 'pointer' }
const subBtn = { flex: 1, minHeight: 54, border: 0, borderRadius: 16, background: 'var(--glass-strong, #fff)', color: 'var(--ink)', font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer' }
const inp = { background: 'var(--fill)', border: 0, borderRadius: 8, padding: '8px 10px', font: 'inherit', fontSize: 16, color: 'var(--ink)', width: '100%', boxSizing: 'border-box' }

function initial() {
  const cfg = loadGameCfg()
  let st = null; try { st = JSON.parse(localStorage.getItem(SKEY)) } catch {}
  const fresh = !st || (cfg.at && cfg.at !== st.cfgAt)   // une nouvelle séance générée remet le jeu à zéro
  if (fresh) st = { tab: 'cartes', deck: newDeck(2), pos: 0, log: [], counts: {}, mode: 'groupe', start: null, mult: 5, cfgAt: cfg.at || null,
    moves: cfg.moves && cfg.moves.length === 4 ? cfg.moves : DEFAULT_MOVES, joker: JOKER_DEFAULT, faces: DEFAULT_FACES, wheel: DEFAULT_WHEEL }
  return { ...st, players: cfg.players || [] }
}

export default function GamesPage() {
  const toast = useToast()
  const [st, setSt] = useState(initial), set = p => setSt(o => ({ ...o, ...(typeof p === 'function' ? p(o) : p) }))
  useEffect(() => { try { const { players, ...keep } = st; localStorage.setItem(SKEY, JSON.stringify(keep)) } catch {} }, [st])
  const [, tick] = useState(0)
  useEffect(() => { if (!st.start) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t) }, [st.start])
  const who = st.mode === 'tour' ? turnOf(st.players, st.log.length) : null
  function record(task, extra = {}) {
    set(o => ({ log: [...o.log, { ...task, who: o.mode === 'tour' ? turnOf(o.players, o.log.length) : null, at: Date.now(), ...extra }], start: o.start || Date.now() }))
  }
  const elapsed = st.start ? fmt(Math.floor((Date.now() - st.start) / 1000)) : '0:00'
  const T = tally(st.log)

  const src = loadGameCfg().src
  return <Page title="Séance ludique" back={src ? '#/seance/' + src + '/chrono' : '#/seance/generer'}>
    <div className="seg" role="tablist">{[['cartes', 'Cartes'], ['des', 'Dés'], ['roue', 'Roue']].map(([k, l]) => <button key={k} role="tab" aria-pressed={st.tab === k} aria-selected={st.tab === k} onClick={() => set({ tab: k })}>{l}</button>)}</div>
    {st.players.length > 1 && <div className="seg" style={{ marginTop: -6 }}>{[['groupe', 'Tout le groupe'], ['tour', 'Chacun son tour']].map(([k, l]) => <button key={k} aria-pressed={st.mode === k} onClick={() => set({ mode: k })}>{l}</button>)}</div>}
    {st.tab === 'cartes' && <Cards st={st} set={set} record={record} who={who} elapsed={elapsed} />}
    {st.tab === 'des' && <Dice st={st} set={set} record={record} who={who} />}
    {st.tab === 'roue' && <Wheel st={st} set={set} record={record} who={who} />}
    {T.length > 0 && <Sec title={'Bilan · ' + st.log.length + ' tirage' + (st.log.length > 1 ? 's' : '') + ' · ' + elapsed}>
      <List>{T.map(x => <div className="row" key={x.move + x.u}><span className="label"><span className="t">{x.txt}</span></span></div>)}</List>
      {st.players.length > 1 && st.log.some(x => x.who) && <p className="foot">{st.players.map(p => p + ' : ' + st.log.filter(x => x.who === p).length + ' tirage(s)').join(' · ')}</p>}
      <button className="btn glass block" style={{ marginTop: 8 }} onClick={() => { set({ deck: newDeck(2), pos: 0, log: [], counts: {}, start: null }); toast('Nouvelle partie') }}>Nouvelle partie (remélanger)</button>
    </Sec>}
  </Page>
}

/* ---------- Cartes ---------- */
function PlayingCard({ c, size = 1 }) {
  const w = 168 * size, h = 236 * size, col = c && !c.joker && red(c.s) ? '#d2263b' : '#11151c'
  if (!c) return <div style={{ width: w, height: h, borderRadius: 16, background: 'repeating-linear-gradient(45deg,#ff9f0a 0 8px,#ffb340 8px 16px)', boxShadow: '0 6px 16px rgba(0,0,0,.15)' }} />
  if (c.joker) return <div role="img" aria-label="Joker" style={{ width: w, height: h, borderRadius: 16, background: '#fff', boxShadow: '0 12px 28px rgba(0,0,0,.22)', display: 'grid', placeItems: 'center', color: '#5e2bd6', fontWeight: 800, fontSize: 30 * size, textAlign: 'center' }}><span>🃏<br />JOKER</span></div>
  const g = SUITS[c.s][0], corner = { position: 'absolute', textAlign: 'center', lineHeight: 1 }
  return <div role="img" aria-label={cardName(c)} style={{ position: 'relative', width: w, height: h, borderRadius: 16, background: '#fff', boxShadow: '0 12px 28px rgba(0,0,0,.22)', color: col, fontWeight: 800 }}>
    <div style={{ ...corner, top: 10, left: 12 }}><div style={{ fontSize: 26 * size }}>{c.v}</div><div style={{ fontSize: 22 * size }}>{g}</div></div>
    <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 96 * size }}>{g}</div>
    <div style={{ ...corner, bottom: 10, right: 12, transform: 'rotate(180deg)' }}><div style={{ fontSize: 26 * size }}>{c.v}</div><div style={{ fontSize: 22 * size }}>{g}</div></div>
  </div>
}
function Cards({ st, set, record, who, elapsed }) {
  const [anim, setAnim] = useState(0)
  const cur = st.pos > 0 ? st.deck[st.pos - 1] : null, left = st.deck.length - st.pos
  const task = cur ? cardTask(cur, st.moves, st.joker) : null
  function draw() {
    unlockAudio()
    if (left <= 0) { set({ deck: newDeck(2), pos: 0 }); return }
    const c = st.deck[st.pos], t = cardTask(c, st.moves, st.joker)
    set({ pos: st.pos + 1 }); record(t, { card: c }); setAnim(a => a + 1); BEEP.change()
  }
  function undo() { if (!st.pos) return; set(o => ({ pos: o.pos - 1, log: o.log.slice(0, -1) })) }
  const recent = st.deck.slice(Math.max(0, st.pos - 5), Math.max(0, st.pos - 1)).reverse()
  return <>
    <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between', margin: '0 4px' }}><span>Carte <b style={{ color: 'var(--ink)' }}>{st.pos}</b> / {st.deck.length}</span><span>Reste {left} · ⏱ {elapsed}</span></div>
    <div style={{ position: 'relative', height: 270, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      {left > 1 && <div style={{ position: 'absolute', transform: 'translate(-30px,6px) rotate(-9deg)' }}><PlayingCard /></div>}
      {left > 0 && <div style={{ position: 'absolute', transform: 'translate(-16px,3px) rotate(-4deg)' }}><PlayingCard /></div>}
      {cur && <div key={anim} className="hx-card-in" style={{ position: 'absolute', transform: 'translateX(22px) rotate(5deg)' }}><PlayingCard c={cur} /></div>}
    </div>
    <div style={hero} aria-live="polite">
      {task ? <><div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>{task.text}</div>
        <div className="small" style={{ color: '#b7bfcc' }}>{who ? 'À ' + who + ' · ' : task.joker ? '' : 'Pour tout le groupe · '}{cardName(cur)}</div></>
        : <div style={{ fontSize: 18, fontWeight: 700 }}>Touchez « Tirer » pour la première carte</div>}
    </div>
    <div className="glass card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 13 }}>
      {st.moves.map((m, i) => <span key={i}><b style={{ color: red(i) ? '#d2263b' : 'inherit' }}>{SUITS[i][0]}</b> {m.name}{m.u === 'm' ? ' (× 10 m)' : m.u === 's' ? ' (× 5 s)' : m.u === 'cal' ? ' (cal)' : ''}</span>)}
      <span className="muted" style={{ gridColumn: 'span 2' }}>🃏 Joker : {st.joker}</span>
    </div>
    {recent.length > 0 && <div style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '0 4px' }}><span className="tiny muted">Dernières :</span>{recent.map((c, i) => <span key={i} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: 34, height: 48, borderRadius: 6, background: '#fff', border: '1px solid #d8dde6', color: !c.joker && red(c.s) ? '#d2263b' : '#11151c', fontWeight: 800, fontSize: 13, lineHeight: 1 }}>{c.joker ? '🃏' : <>{c.v}<span style={{ fontSize: 15 }}>{SUITS[c.s][0]}</span></>}</span>)}</div>}
    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
      <button style={subBtn} onClick={undo} disabled={!st.pos}>↶ Remettre</button>
      <button style={bigBtn} onClick={draw}>{left <= 0 ? 'Paquet fini · remélanger' : st.pos ? 'Fait · carte suivante' : 'Tirer la première carte'}</button>
    </div>
    <details style={{ marginTop: 12 }}><summary className="small muted" style={{ cursor: 'pointer', minHeight: 32 }}>Modifier les règles</summary>
      <div className="glass card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {st.moves.map((m, i) => <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b style={{ width: 20, color: red(i) ? '#d2263b' : 'inherit' }}>{SUITS[i][0]}</b>
          <input style={inp} value={m.name} aria-label={'Mouvement ' + SUITS[i][1]} onChange={e => { const v = e.target.value; set(o => ({ moves: o.moves.map((x, k) => k === i ? { name: v, u: unitOf(v) } : x) })) }} /></label>)}
        <label className="small">Joker<input style={{ ...inp, marginTop: 4 }} value={st.joker} onChange={e => set({ joker: e.target.value })} /></label>
        <div className="tiny muted">Valeur = nombre de répétitions (as 11, figures 10) ; × 10 m pour la course, les fentes et le sled ; calories pour SkiErg, rameur, vélo ; × 5 s pour la planche.</div>
      </div>
    </details>
  </>
}

/* ---------- Dés ---------- */
const PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]] }
function Die({ n, color = '#fff', pip = '#11151c', rot = 0, label }) {
  const s = 112, d = s * 0.16, pad = s * 0.2, step = (s - 2 * pad) / 2
  return <div role="img" aria-label={label + ' : ' + n} style={{ position: 'relative', width: s, height: s, borderRadius: 22, background: color, boxShadow: 'inset 0 -6px 0 rgba(0,0,0,.08), 0 10px 22px rgba(0,0,0,.18)', transform: `rotate(${rot}deg)`, transition: 'transform .15s' }}>
    {PIPS[n].map(([r, c], i) => <i key={i} style={{ position: 'absolute', width: d, height: d, borderRadius: '50%', background: pip, left: pad + c * step - d / 2, top: pad + r * step - d / 2 }} />)}
  </div>
}
function Dice({ st, set, record, who }) {
  const last = [...st.log].reverse().find(x => x.dice)
  const [face, setFace] = useState(last ? last.dice : [4, 6]), [rolling, setRolling] = useState(false), timer = useRef()
  useEffect(() => () => clearInterval(timer.current), [])
  const task = last && !rolling ? diceTask(last.dice[0], last.dice[1], st.faces, st.mult) : null
  function roll() {
    if (rolling) return; unlockAudio(); setRolling(true); let k = 0
    timer.current = setInterval(() => {
      setFace([rollDie(), rollDie()]); BEEP.tick(); k++
      if (k >= 8) { clearInterval(timer.current); const a = rollDie(), b = rollDie(); setFace([a, b]); setRolling(false); record(diceTask(a, b, st.faces, st.mult), { dice: [a, b] }); BEEP.change() }
    }, 90)
  }
  return <>
    <div style={{ display: 'flex', justifyContent: 'center', gap: 22, padding: '18px 0 14px' }}>
      <Die n={face[0]} rot={rolling ? (face[0] * 37) % 40 - 20 : -8} label="Dé du mouvement" />
      <Die n={face[1]} color="#ff9f0a" pip="#1a1205" rot={rolling ? (face[1] * 53) % 40 - 20 : 7} label="Dé de la quantité" />
    </div>
    <div style={hero} aria-live="polite">
      {task ? <><div className="small" style={{ color: '#ffb340', fontWeight: 700, letterSpacing: '.04em' }}>LANCER {st.log.filter(x => x.dice).length}{who ? ' · À ' + who.toUpperCase() : ''}</div>
        <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>{task.text}</div>
        <div className="small" style={{ color: '#b7bfcc' }}>Dé orange {last.dice[1]} × {st.mult}{task.u === 'm' || task.u === 's' ? ' × 2' : ''}</div></>
        : <div style={{ fontSize: 18, fontWeight: 700 }}>{rolling ? 'Les dés roulent…' : 'Dé blanc = mouvement · dé orange = quantité'}</div>}
    </div>
    <div className="glass card" style={{ marginTop: 10 }}>
      {st.faces.map((f, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0', background: task && last.dice[0] === i + 1 ? 'rgba(255,159,10,.15)' : 'transparent', borderRadius: 8 }}>
        <b style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--fill)', display: 'grid', placeItems: 'center', fontSize: 12, flex: 'none' }}>{i + 1}</b>
        <input style={{ ...inp, padding: '4px 8px', background: 'transparent' }} value={f} aria-label={'Face ' + (i + 1)} onChange={e => { const v = e.target.value; set(o => ({ faces: o.faces.map((x, k) => k === i ? v : x) })) }} /></div>)}
      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, whiteSpace: 'nowrap' }}>Dé orange ×
        <select style={{ ...inp, width: 'auto' }} value={st.mult} onChange={e => set({ mult: +e.target.value })}>{[1, 2, 3, 5, 10].map(m => <option key={m} value={m}>{m}</option>)}</select>
        <span className="tiny muted" style={{ whiteSpace: 'normal' }}>répétitions ou calories (× 2 pour les mètres et les secondes)</span></label>
    </div>
    <button style={{ ...bigBtn, width: '100%', marginTop: 10 }} onClick={roll} disabled={rolling}>🎲 {rolling ? '…' : 'Lancer les dés'}</button>
  </>
}

/* ---------- Roue ---------- */
function WheelSvg({ items, angle, spinning }) {
  const n = items.length, R = 150, c = 160
  const pt = (a, r = R) => [c + r * Math.cos(a), c + r * Math.sin(a)]
  return <svg width="300" height="300" viewBox="0 0 320 320" role="img" aria-label={'Roue de ' + n + ' cases'}>
    <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '160px 160px', transition: spinning ? 'transform 3.6s cubic-bezier(.12,.7,.18,1)' : 'none' }}>
      {items.map((t, i) => {
        const a0 = i / n * 2 * Math.PI - Math.PI / 2, a1 = (i + 1) / n * 2 * Math.PI - Math.PI / 2, am = (a0 + a1) / 2
        const [x0, y0] = pt(a0), [x1, y1] = pt(a1), [tx, ty] = pt(am, R * 0.6)
        return <g key={i}><path d={`M${c},${c} L${x0},${y0} A${R},${R} 0 ${n === 1 ? 1 : 0} 1 ${x1},${y1} Z`} fill={COLORS[i % COLORS.length]} stroke="#fff" strokeWidth="3" />
          <text x={tx} y={ty} fill="#fff" fontSize={n > 8 ? 11 : 13} fontWeight="700" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${am * 180 / Math.PI + (Math.cos(am) < -0.01 ? 180 : 0)} ${tx} ${ty})`}>{t.length > 16 ? t.slice(0, 15) + '…' : t}</text></g>
      })}
    </g>
    <circle cx="160" cy="160" r="30" fill="#fff" stroke="#11151c" strokeWidth="3" />
  </svg>
}
function Wheel({ st, set, record, who }) {
  const items = st.wheel.filter(x => x.trim()).slice(0, 12)
  const lastW = [...st.log].reverse().find(x => x.wheel != null)
  const [angle, setAngle] = useState(lastW ? wheelAngle(lastW.wheel, items.length, 0, 0) : 0), [spinning, setSpinning] = useState(false), [txt, setTxt] = useState(st.wheel.join('\n'))
  function spin() {
    if (spinning || items.length < 2) return; unlockAudio()
    const i = spinWheel(items, st.counts), to = wheelAngle(i, items.length, angle)
    setSpinning(true); requestAnimationFrame(() => setAngle(to)); BEEP.tick()
    setTimeout(() => {
      setSpinning(false); const t = items[i], joker = /joker/i.test(t)
      const m = t.match(/^(\d+)\s*(m|cal|s)?\s+(.*)$/i), u = m ? (m[2] ? m[2].toLowerCase() : 'reps') : null
      record({ text: joker ? 'Joker : celui qui a tourné choisit la case' : t, move: m ? m[3] : null, n: m ? +m[1] : 0, u: u || 'reps', joker }, { wheel: i })
      set(o => ({ counts: { ...o.counts, [i]: (o.counts[i] || 0) + 1 } })); BEEP.change()
    }, 3700)
  }
  const shown = lastW && !spinning ? lastW : null
  return <>
    <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingTop: 10 }}>
      <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '14px solid transparent', borderRight: '14px solid transparent', borderTop: '26px solid #ff375f', zIndex: 1, filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.25))' }} />
      <button onClick={spin} aria-label="Faire tourner la roue" style={{ border: 0, padding: 0, background: 'none', borderRadius: '50%', boxShadow: '0 14px 30px rgba(0,0,0,.2)', cursor: 'pointer' }}><WheelSvg items={items} angle={angle} spinning={spinning} /></button>
    </div>
    <div style={{ ...hero, marginTop: 12 }} aria-live="polite">
      {shown ? <><div className="small" style={{ color: '#ffb340', fontWeight: 700, letterSpacing: '.04em' }}>TOUR {st.log.filter(x => x.wheel != null).length} · {who ? 'À ' + who.toUpperCase() : 'TOUT LE GROUPE'}</div>
        <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>{shown.text}</div></>
        : <div style={{ fontSize: 18, fontWeight: 700 }}>{spinning ? 'La roue tourne…' : 'Touchez la roue ou le bouton'}</div>}
    </div>
    <button style={{ ...bigBtn, width: '100%', marginTop: 10 }} onClick={spin} disabled={spinning || items.length < 2}>🎡 Tourner la roue</button>
    <details style={{ marginTop: 12 }}><summary className="small muted" style={{ cursor: 'pointer', minHeight: 32 }}>Modifier les cases ({items.length})</summary>
      <div className="glass card">
        <textarea rows={8} style={{ ...inp, resize: 'vertical' }} value={txt} aria-label="Cases de la roue, une par ligne" onChange={e => setTxt(e.target.value)} onBlur={() => set({ wheel: txt.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12), counts: {} })} />
        <div className="tiny muted" style={{ marginTop: 6 }}>Une case par ligne, 2 à 12 cases. Commencez par un nombre (« 20 wall balls », « 400 m course », « 15 cal SkiErg ») pour qu’il compte dans le bilan. Une case déjà sortie devient plus rare.</div>
      </div>
    </details>
  </>
}
