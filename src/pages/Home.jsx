import React, { useMemo, useState } from 'react'
import { QuickSheet } from './Activity.jsx'
import { useApp } from '../App.jsx'
import { Page, Sec, List, Row, Stat, Empty, Icon, Sheet, useLoad } from '../ui.jsx'
import { api, setDemo } from '../lib/api.js'
import { sleepStats, fmtH } from '../lib/sleep.js'
import { Ring } from '../charts.jsx'
import { fmt, fd, frDate, daysUntil, tone } from '../lib/hyrox.js'
import { summary, insights } from '../lib/analyze.js'
import { buildProgram, wellNorm } from '../lib/program.js'
import { trainingLoad } from '../lib/load.js'
import { targets, DAY_TYPES } from '../lib/nutrition.js'
import { gaps as dietGaps } from '../lib/diet.js'
import { NutriGauges, SyncStale } from './Me.jsx'
import { sessionRPE } from '../lib/load.js'
import { useToast } from '../ui.jsx'
import { plansOf, upcoming, RACE_TYPE, KIND, activeTeams, partnerOf, isKeeperOnly, athleteNames, mainRace, teamName } from './common.js'
import { normData } from '../lib/session.js'
import { isCustom, customSummary, exLabel, isPlanned, isQuick } from '../lib/custom.js'
import { useTodayPlan } from './Plan.jsx'
import { LiveNow } from './Fans.jsx'
import { TrainSheet } from './Train.jsx'
import { todayISO } from '../lib/hyrox.js'
import { toneOf, adaptLine, TONE_PROMPT } from '../lib/tone.js'
import { useHkPending } from './HealthImport.jsx'
import { appleAI, appleAIWrite, alarmSchedule } from '../lib/native.js'
import { alarmOf, nextAlarms, alarmPhrase, alarmTitle } from '../lib/alarm.js'
import { scheduleReminders } from '../lib/notify.js'
import { weeklyReport } from '../lib/weekly.js'
import { sessionDur } from './Groups.jsx'
import { widgetGlance } from '../lib/native.js'
import { glanceOf } from '../lib/glance.js'

export default function Home() {
  const { profile, races, sessions, teams, loaded } = useApp()
  const ups = upcoming(races), next = ups[0], main = mainRace(races)
  const days = next ? daysUntil(next.race_date) : null, mainDays = main ? daysUntil(main.race_date) : null
  const plans = plansOf(teams)
  const last = sessions.find(s => !isKeeperOnly(s, profile.id, teams) && !isCustom(s))
  const lastCustom = sessions.find(s => !isKeeperOnly(s, profile.id, teams) && isCustom(s) && !isPlanned(s) && !isQuick(s))
  const tp = useTodayPlan()
  const weekDone = useMemo(() => { if (!tp) return { n: 0, done: 0 }; const w = tp.week.days.filter(d => d.key !== 'repos'); return { n: w.length, done: w.filter(d => tp.doneOn(d.date)).length, extra: tp.extraOn ? [...new Set(tp.week.days.map(d => d.date))].reduce((a, x) => a + tp.extraOn(x), 0) : 0 } }, [tp && tp.week, sessions])
  const focus = tp && (tp.gaps || []).find(g => g.kind !== 'test')
  const tl = useMemo(() => trainingLoad(sessions, profile.id), [sessions])
  // Mesures de Santé chargées ici (et pas seulement via le programme : sans programme, la FC au repos restait vide)
  const vitals = useLoad(() => profile.consent_health ? api.journal.list('vitals') : [], [profile.consent_health])
  const rhr = useMemo(() => { const L = (vitals.data && vitals.data.length ? vitals.data : (tp && tp.vitals)) || []; const e = L.find(x => x.data && x.data.rhr != null); if (!e) return null; const xs = L.filter(x => x !== e && x.data && x.data.rhr != null).slice(0, 28).map(x => x.data.rhr); return { v: e.data.rhr, avg: xs.length >= 3 ? xs.reduce((a, b) => a + b, 0) / xs.length : null } }, [tp && tp.vitals, vitals.data])
  const wb = useLoad(() => profile.consent_health ? api.journal.list('wellbeing') : [], [])
  const wToday = (wb.data || []).find(e => e.day === todayISO()), wn = wToday ? wellNorm(wToday) : null
  const formeScore = wn ? Math.max(wn.fatigue || 0, wn.soreness || 0, 5 - (wn.sleep ?? 5)) : null
  const formeToday = formeScore == null ? null : formeScore >= 4 ? 'Fatigue' : formeScore >= 3 ? 'Moyenne' : 'Bonne'
  const formeTone = formeScore == null ? '' : formeScore >= 4 ? 'bad' : formeScore >= 3 ? 'even' : 'good'
  const lastSim = useMemo(() => sessions.find(s => !isCustom(s) && (s.kind === 'simulation' || s.kind === 'course') && !isKeeperOnly(s, profile.id, teams) && normData(s.data).cp[30] != null), [sessions])
  const lastSimSum = useMemo(() => lastSim ? summary(lastSim, lastSim.plan || plans[lastSim.team_id]) : null, [lastSim])
  const dayId = !tp ? 'entrainement' : tp.d.key === 'repos' ? 'repos' : ['simu', 'compromis', 'seuil', 'allure'].includes(tp.d.key) ? 'intense' : 'entrainement'
  const dietJ = useLoad(() => api.journal.list('diet'), [])
  const dietG = (dietJ.data || [])[0] ? dietGaps((dietJ.data || [])[0].data, profile, dayId) : null
  const nut = targets(profile, dayId), dayLabel = 'journée ' + (DAY_TYPES.find(x => x.id === dayId) || {}).label.toLowerCase()
  const [train, setTrain] = useState(false), [quick, setQuick] = useState(false)
  const plannedToday = sessions.filter(s => isPlanned(s) && s.session_date === todayISO() && !isKeeperOnly(s, profile.id, teams))
  // Séance du jour où je suis athlète, pas encore terminée (ex. entraînement duo créé par le partenaire) : accès direct au chrono
  const openToday = sessions.filter(s => s.session_date === todayISO() && Object.values(s.athletes || {}).includes(profile.id) && !isPlanned(s) && !isQuick(s)
    && (isCustom(s) ? !customSummary(s).complete : normData(s.data).cp[30] == null))
  const toKeep = sessions.filter(s => isKeeperOnly(s, profile.id, teams) && (isCustom(s) ? !customSummary(s).complete : normData(s.data).cp[30] == null))
  const sum = useMemo(() => last ? summary(last, last.plan || plans[last.team_id]) : null, [last, teams])
  const tips = sum ? insights(sum) : []
  const today = useMemo(() => {
    const p = buildProgram({ weeks: mainDays != null ? Math.ceil(mainDays / 7) : null, format: main && main.format, weak: sum ? sum.stations.filter(x => x.d > 8).sort((a, b) => b.d - a.d).map(x => x.id) : [] })
    return { p, d: p.days[(new Date().getDay() + 6) % 7] }
  }, [mainDays, sum])
  const myTeams = activeTeams(teams, profile.id)
  const hour = new Date().getHours()
  const sl = useLoad(() => profile.consent_health ? api.journal.list('sleep') : [], [])
  const sst = sleepStats(sl.data || []), lastNight = (sl.data || [])[0]
  // À traiter : ressenti pas encore noté sur une séance des 7 derniers jours
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)
  const toRate = sessions.filter(s => s.session_date >= since && s.session_date <= todayISO() && !isPlanned(s) && Object.values(s.athletes || {}).includes(profile.id)
    && (isCustom(s) ? customSummary(s).done > 0 : normData(s.data).cp.some(v => v != null)) && sessionRPE(s, profile.id) == null).slice(0, 3)

  const demoBar = api.demo ? <div className="note" style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ flex: 1 }}><b>Mode démo</b> : données fictives, gardées dans ce navigateur.</span><button className="btn small" onClick={() => setDemo(false)}>Quitter</button></div> : null
  const nextCard = next ? <a href={'#/course/' + next.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, color: '#fff', background: '#11151c', borderRadius: 22, marginTop: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="tiny" style={{ fontWeight: 700, letterSpacing: '.06em', color: '#ffb340' }}>PROCHAINE COURSE</span><span className="spacer" /><span className="tiny" style={{ color: '#b7bfcc' }}>{frDate(next.race_date)}</span></div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 800, fontSize: 19 }}>{next.name}</div>
          <div className="small" style={{ color: '#b7bfcc' }}>{[RACE_TYPE(next), next.city].filter(Boolean).join(' · ')}</div></div>
        <div className="num" style={{ fontSize: 38, fontWeight: 800, lineHeight: 1 }}>{days === 0 ? 'Jour J' : 'J-' + days}</div>
      </div>
      {next.goal_seconds ? <div className="small" style={{ color: '#d6dbe4' }}>Objectif <b style={{ color: '#fff' }}>{fmt(next.goal_seconds)}</b>{ups.length > 1 ? ' · ensuite : ' + ups[1].name : ''}</div>
        : ups.length > 1 ? <div className="small" style={{ color: '#d6dbe4' }}>Ensuite : {ups[1].name} · {frDate(ups[1].race_date)}</div> : null}
    </a> : <a href="#/plan/courses" className="glass card" style={{ display: 'block', color: 'inherit', marginTop: 0 }}><b>Aucune course prévue</b><div className="small muted">Ajoutez votre prochaine course pour construire le plan →</div></a>
  const quickBtns = <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, margin: '10px 0' }}>
    {[['#/plan', 'cal', '#0a84ff', 'Mon plan', 'semaine et courses'], ['#/seance/specifique', 'plus', '#1f9d4d', 'Exercice', 'composer une séance'], ['#/moi/sante?t=forme', 'heart', '#e0662a', 'Forme', formeToday ? formeToday.toLowerCase() : 'à saisir']].map(([h, i, c, t, sub]) =>
      <a key={h} href={h} className="glass card" style={{ margin: 0, padding: '10px 12px', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 4 }}><Icon name={i} size={20} style={{ color: c }} /><b style={{ fontSize: 14 }}>{t}</b><span className="tiny muted">{sub}</span></a>)}
  </div>
  // Rappel intelligent (version 2) : une seule chose utile à faire maintenant, la plus importante
  const lastTest = sessions.find(x => /test de niveau/i.test(x.name || ''))
  const testDays = lastTest ? Math.round((Date.now() - Date.parse(lastTest.session_date)) / 864e5) : null
  const sgt = toneOf(profile) === 'sergent'
  const reminder = (() => {
    if (tp && !tp.done && tp.d.key !== 'repos' && hour >= 17 && !plannedToday.length) return { t: (sgt ? 'Debout, soldat : ' : '') + 'ta séance du jour t’attend', s: tp.d.title + ' · ' + tp.d.min + ' min', h: '#/plan', c: '#0a84ff' }
    if (lastNight && lastNight.data && lastNight.data.asleep < 360 && lastNight.day >= new Date(Date.now() - 864e5).toISOString().slice(0, 10)) return { t: 'Nuit courte (' + fmtH(lastNight.data.asleep) + ')', s: 'Séance allégée possible : notez votre forme, le programme s’adapte', h: '#/moi/sante?t=forme', c: '#5e5ce6' }
    if (main && (testDays == null || testDays >= 28)) return { t: 'Test de niveau conseillé', s: (testDays == null ? 'Pas encore fait' : 'Le dernier date de ' + testDays + ' jours') + ' : il recalcule vos objectifs et la projection', h: '#/seance/specifique?tpl=test-niveau', c: '#1f9d4d' }
    return null
  })()
  // Bilan de la semaine (dimanche et lundi à l'accueil, notification le dimanche soir)
  const weekRep = useMemo(() => weeklyReport({ today: todayISO(), tone: toneOf(profile), sleep: sl.data || [],
    sessions: sessions.filter(s => Object.values(s.athletes || {}).includes(profile.id) && !isPlanned(s) && (isCustom(s) ? customSummary(s).done > 0 : normData(s.data).cp.some(v => v != null))),
    durOf: s => sessionDur(s.data), planned: tp ? { done: weekDone.done, total: weekDone.n } : null,
    nextWeek: tp && tp.weekNext ? tp.weekNext.days.filter(d => d.key !== 'repos') : [], race: next ? { name: next.name, days } : null }), [sessions, sl.data, tp && tp.week, next && next.id])
  // Notifications (app iPhone / Android) : séance du jour à 18 h, veille et J-7 de course, test de niveau
  const { settings } = useApp()
  React.useEffect(() => { if (!loaded) return
    scheduleReminders({ today: todayISO(), plan: tp && tp.d.key !== 'repos' ? { title: tp.d.title, done: !!tp.done || plannedToday.length > 0 } : null, race: next || null, testDue: !!main && (testDays == null || testDays >= 28), tone: toneOf(profile),
      weekly: { title: 'Bilan de ta semaine', body: weekRep.lines.join(' · ') } }, settings.notif !== false)
  }, [loaded, tp && tp.done, next && next.id, settings.notif, weekRep.lines.join()])
  // Réveil (iPhone iOS 26) : les 7 prochaines sonneries, avec la phrase du coach préparée d'après le plan ; rien si désactivé
  React.useEffect(() => { if (!loaded) return
    const A = alarmOf(settings), tone = toneOf(profile)
    const soft = formeToday === 'Fatigue' || !!(sst && sst.avg < 360)
    const days = tp ? [...tp.week.days, ...((tp.weekNext && tp.weekNext.days) || [])] : []
    const list = nextAlarms(A, 7).map(a => ({ id: a.iso, at: a.date.getTime(), title: alarmTitle(tone, soft), phrase: A.phrase ? alarmPhrase(a, { days, race: next, tone, soft }) : '',
      sound: A.sound === 'auto' ? (tone === 'sergent' || tone === 'exigeant' ? 'clairon' : 'doux') : A.sound, voice: A.voice, smart: !!A.smart, window: A.window }))
    alarmSchedule(list).catch(() => {})
  }, [loaded, JSON.stringify(settings.alarm || null), tp && tp.week, next && next.id, formeToday, profile.coach_tone])
  // Widgets iPhone et complications de la montre : prochaine course et séances des deux semaines
  React.useEffect(() => { if (!loaded) return
    widgetGlance(glanceOf({ today: todayISO(), race: next, raceType: next ? RACE_TYPE(next) : '', goal: next && next.goal_seconds ? fmt(next.goal_seconds) : '', tp, planned: plannedToday.map(s => s.name), rhr, forme: formeToday }))
  }, [loaded, tp && tp.done, tp && tp.week, next && next.id, plannedToday.length, rhr && rhr.v, formeToday])
  const longDate = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return <Page title={(hour < 18 ? 'Bonjour ' : 'Bonsoir ') + (profile.display_name || '')} subtitle={longDate.charAt(0).toUpperCase() + longDate.slice(1)}>
    {demoBar}
    <LiveNow sessions={sessions} me={profile.id} />
    {nextCard}
    {next && days != null && days <= 1 && <a href={'#/course/' + next.id + '/jour'} className="glass card" style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit', borderLeft: '4px solid #ff375f', marginTop: 10 }}><Icon name="flag" size={20} style={{ color: '#ff375f' }} /><span style={{ flex: 1 }}><b>{days === 0 ? 'Mode jour de course' : 'Demain, c’est le jour J'}</b><div className="small muted">Horaires, échauffement, plan de passage et nutrition</div></span><Icon name="chev" size={14} className="chev" /></a>}
    <HkBanner />
    {quickBtns}
    {weekRep.show && weekRep.n + (tp ? 1 : 0) > 0 && <div className="glass card" style={{ borderLeft: '4px solid #5e5ce6', marginTop: 0 }}>
      <div className="tiny" style={{ fontWeight: 700, color: '#5e5ce6', letterSpacing: '.04em' }}>BILAN DE LA SEMAINE · {frDate(weekRep.mon).slice(0, 5)} → {frDate(weekRep.sun).slice(0, 5)}</div>
      <b>{weekRep.head}</b>{weekRep.lines.map((l, i) => <div key={i} className="small muted">{l}</div>)}
    </div>}
    {reminder && <a href={reminder.h} className="glass card" style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit', borderLeft: '4px solid ' + reminder.c, marginTop: 0 }}><Icon name="spark" size={20} style={{ color: reminder.c }} /><span style={{ flex: 1 }}><b>{reminder.t}</b><div className="small muted">{reminder.s}</div></span><Icon name="chev" size={14} className="chev" /></a>}
    {openToday.length > 0 && <List>{openToday.slice(0, 3).map(s => { const other = ['A', 'B'].find(w => s.athletes && s.athletes[w] && s.athletes[w] !== profile.id)
      const started = s.data && s.data.startedAt != null
      return <Row key={s.id} icon={started ? 'play' : 'timer'} color={started ? '#30d158' : '#0a84ff'} title={s.name}
        sub={(other ? 'Avec ' + ((s.names && s.names[other]) || 'votre partenaire') + ' · ' : '') + (started ? 'en cours' : 'aujourd’hui, pas encore démarrée') + (s.owner !== profile.id ? ' · créée par votre duo' : '')}
        href={'#/seance/' + s.id + '/chrono'} /> })}</List>}
    <div className="glass card" style={{ borderLeft: '4px solid var(--accent)', marginTop: 0 }}>
      <div className="tiny" style={{ color: 'var(--accent)', fontWeight: 700, letterSpacing: '.04em' }}>AUJOURD’HUI{tp ? ' · ' + tp.phase.label.toUpperCase() : ''}</div>
      {plannedToday.length > 0 ? <>
        <div style={{ fontWeight: 700, fontSize: 19, margin: '2px 0' }}>{plannedToday[0].name}</div><div className="small muted">Séance prévue aujourd’hui</div>
        <div className="row-gap" style={{ marginTop: 10 }}><a className="btn" style={{ flex: 2 }} href={'#/seance/' + plannedToday[0].id + '/chrono'}><Icon name="play" size={18} />Lancer</a><button className="btn glass" style={{ flex: 1 }} onClick={() => setTrain(true)}>Autre</button></div>
      </> : tp ? <>
        <div style={{ fontWeight: 700, fontSize: 19, margin: '2px 0', textDecoration: tp.done && tp.d.key !== 'repos' ? 'line-through' : 'none' }}>{tp.d.title}</div>
        <div className="small muted">{tp.done && tp.d.key !== 'repos' ? '✓ Séance validée. Pensez à la récupération.' : tp.d.detail}</div>
        {!tp.done && tp.d.adapted && tp.d.was && <CoachAdapt d={tp.d} profile={profile} />}
        <div className="row-gap" style={{ marginTop: 10 }}>
          {tp.d.key === 'repos' || tp.done ? <a className="btn" style={{ flex: 2 }} href="#/moi/etirements"><Icon name="leaf" size={18} />Étirements</a>
            : <a className="btn" style={{ flex: 2 }} href="#/plan"><Icon name="play" size={18} />Préparer la séance</a>}
          <button className="btn glass" style={{ flex: 1 }} onClick={() => setTrain(true)}>Autre</button></div>
      </> : <>
        <div style={{ fontWeight: 700, fontSize: 19, margin: '2px 0' }}>{today.d.title}</div><div className="small muted">{today.d.detail}</div>
        <div className="row-gap" style={{ marginTop: 10 }}><a className="btn" style={{ flex: 2 }} href="#/plan"><Icon name="cal" size={18} />Créer mon plan</a><button className="btn glass" style={{ flex: 1 }} onClick={() => setTrain(true)}>S’entraîner</button></div>
      </>}
    </div>

    {profile.consent_health && <FormeQuick wb={wb} />}
    {(toRate.length > 0 || toKeep.length > 0) && <h2 className="sec">À traiter</h2>}
    {(toRate.length > 0 || toKeep.length > 0) && <List>
      {toKeep.map(s => <Row key={s.id} icon="timer" color="#30d158" title={'Pointer ' + (athleteNames(s) || s.name)} sub={s.name} href={'#/seance/' + s.id + '/chrono'} />)}
      {toRate.map(s => <Row key={s.id} icon="spark" color="#ff9f0a" title="Noter mon ressenti" sub={s.name + ' · ' + frDate(s.session_date)} href={'#/seance/' + s.id + '/temps'} />)}
    </List>}
    {profile.consent_health && <SyncStale />}
    {train && <TrainSheet tp={tp} onClose={() => setTrain(false)} />}
    {quick && <QuickSheet onClose={() => setQuick(false)} />}
    {tp && <h2 className="sec">Ma semaine</h2>}
    {tp && <a href="#/plan" className="glass card" style={{ display: 'block', color: 'inherit', marginTop: 0 }}>
      <div className="row-gap"><b>Ma progression</b><span className="spacer" />{tp.prog && <span className={'badge ' + (tp.prog.status === 'behind' ? 'accent' : tp.prog.status === 'ahead' ? 'good' : '')}>{tp.prog.status === 'behind' ? 'Rythme à ajuster' : tp.prog.status === 'ahead' ? 'En avance' : tp.prog.status === 'race' ? 'À recalculer' : 'Dans les temps'}</span>}<Icon name="chev" size={14} className="chev" /></div>
      {tp.prog && <><div className="small muted" style={{ marginTop: 4 }}>Semaine {tp.wi + 1}/{tp.W} · {tp.phase.label}{tp.raceName ? ' · ' + tp.raceName : ''}</div>
        <div style={{ height: 8, borderRadius: 99, background: 'var(--fill)', margin: '8px 0 4px', position: 'relative', overflow: 'hidden' }}>
          <i style={{ position: 'absolute', inset: 0, width: (tp.prog.total ? Math.min(1, (tp.prog.doneAll + (tp.extrasAll || 0)) / tp.prog.total) * 100 : 0) + '%', background: 'var(--good, #30d158)', opacity: .4, borderRadius: 99 }} />
          <i style={{ position: 'absolute', inset: 0, width: (tp.prog.total ? tp.prog.doneAll / tp.prog.total * 100 : 0) + '%', background: 'var(--good, #30d158)', borderRadius: 99 }} />
          <i style={{ position: 'absolute', top: 0, bottom: 0, left: ((tp.wi + ((new Date().getDay() + 6) % 7 + 1) / 7) / tp.W * 100) + '%', width: 2, background: 'var(--ink)' }} title="Aujourd’hui" /></div>
        <div className="row-gap tiny muted"><span>{tp.prog.doneAll}/{tp.prog.total} séances du plan{tp.extrasAll ? ' + ' + tp.extrasAll + ' en plus' : ''}{tp.prog.adh != null ? ' · assiduité ' + Math.round(tp.prog.adh * 100) + ' %' : ''}</span><span className="spacer" /><span>cette semaine {weekDone.done}/{weekDone.n}{weekDone.extra ? ' + ' + weekDone.extra : ''}</span></div></>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 8 }}>{tp.week.days.filter(d => (d.slot || 1) === 1).map(d => { const done0 = tp.doneOn(d.date), extra = tp.extraOn ? tp.extraOn(d.date) : 0, rest0 = d.key === 'repos' || (d.date < (tp.created || '') && !done0)
        // Jour de repos (ou hors plan) avec une séance faite : coché « + » (séance en plus du plan)
        const done = done0 || extra > 0, rest = rest0 && !done, past = d.date < tp.today, isT = d.date === tp.today
        const bg = done ? 'var(--good, #30d158)' : rest ? 'var(--fill)' : past ? 'var(--fill)' : 'transparent'
        return <div key={d.date} style={{ textAlign: 'center' }}><div className="tiny muted" style={{ fontWeight: isT ? 800 : 500, color: isT ? 'var(--accent)' : undefined }}>{d.day.slice(0, 1)}</div>
          <div title={d.title} style={{ height: 30, borderRadius: 8, marginTop: 3, background: bg, border: !rest && !done && !past ? '1.5px solid var(--accent)' : isT ? '1.5px solid var(--accent)' : '0', display: 'grid', placeItems: 'center', color: done ? '#fff' : 'var(--ink-3)', fontSize: 12, fontWeight: 700 }}>{done ? (rest0 ? '+' : extra > 0 ? '✓+' : '✓') : rest ? '' : past ? '×' : (d.zone || '').replace('Z3–Z4', 'Z3')}</div></div> })}</div>
      <div className="small muted" style={{ marginTop: 8 }}>{focus ? <>Focus : <b>{focus.label}</b> · </> : null}charge 7 j : {tl.ratio != null && tl.chronic > 30 ? tl.ratio.toFixed(1).replace('.', ',') + ' × votre moyenne' : Math.round(tl.acute) + ' pts'}</div>
    </a>}

    {profile.consent_health && <><h2 className="sec">Récupération</h2><a href="#/moi/sante?t=forme" style={{ color: 'inherit' }}><div className="stats three">
      <Stat k="Nuit" v={lastNight && lastNight.day >= new Date(Date.now() - 864e5).toISOString().slice(0, 10) ? fmtH(lastNight.data.asleep) : '—'} d={sst ? 'moy. ' + fmtH(sst.avg) : 'à noter'} tone={sst && sst.avg < 420 ? 'bad' : ''} />
      <Stat k="FC repos" v={rhr ? rhr.v : '—'} d={rhr && rhr.avg ? 'moy. ' + Math.round(rhr.avg) + ' bpm' : 'synchro Santé'} tone={rhr && rhr.avg && rhr.v >= rhr.avg + 4 ? 'bad' : ''} />
      <Stat k="Forme" v={formeToday ? formeToday : '—'} d={formeToday ? 'aujourd’hui' : 'à renseigner'} tone={formeTone} />
    </div></a></>}

    <h2 className="sec">Nutrition du jour · {nut.kcal} kcal, {nut.prot} g de protéines</h2>
    {dietG ? <a href="#/moi/nutrition" style={{ color: 'inherit', display: 'block' }}><NutriGauges G={dietG} day={dayId} limit={6} /></a>
      : <a href="#/moi/nutrition" className="glass card" style={{ display: 'block', color: 'inherit' }}><b>Vos apports face à vos besoins</b><div className="small muted">Décrivez votre alimentation habituelle (2 min) pour voir ici les jauges énergie, protéines, glucides, fer… avec le besoin du jour ({dayLabel.replace('journée ', '')}). →</div></a>}

    {lastCustom && <Sec title="Dernière séance personnalisée"><List>{(() => { const c = customSummary(lastCustom); return <Row icon="bolt" color="#bf5af2" title={lastCustom.name} sub={`${frDate(lastCustom.session_date)} · ${c.done}/${c.n} étapes · ${[...new Set(c.steps.map(exLabel))].slice(0, 3).join(', ')}`} value={c.achievement != null ? Math.round(c.achievement * 100) + ' %' : ''} href={'#/seance/' + lastCustom.id + '/stats'} /> })()}</List></Sec>}
    <Sec title="Dernier Hyrox ou simulation">
      {!loaded ? <p className="muted">Chargement…</p> : !last ? <div className="glass card"><Empty icon="timer">Aucun Hyrox ni simulation enregistré pour l’instant.</Empty>
        <div className="row-gap" style={{ justifyContent: 'center', flexWrap: 'wrap' }}><a className="btn glass small" href="#/seance/nouvelle?apres=1">Ajouter un Hyrox déjà fait</a><a className="btn glass small" href="#/seance/nouvelle">Lancer une simulation</a></div></div> : <>
        <a href={'#/seance/' + last.id + '/stats'} style={{ color: 'inherit' }}>
          <div className="stats">
            <Stat k={last.name} v={fmt(sum.all.t)} d={sum.all.n ? fd(sum.all.d) + ' vs objectif' : KIND[last.kind]} tone={tone(sum.all.d)} />
            <Stat k="Allure course" v={sum.pace ? fmt(sum.pace) + '/km' : '—'} d={frDate(last.session_date)} />
          </div>
        </a>
        {tips.length > 0 && <div className="glass card">{tips.slice(0, 3).map((t, i) => <div className="tip" key={i}><span className={'dot ' + t.tone} /><span className="small">{t.text}</span></div>)}
          <a className="link small" href={'#/seance/' + last.id + '/coach'}>Conseils du coach →</a></div>}
      </>}
    </Sec>
  </Page>
}

/** Forme du jour en un geste (le détail sommeil / courbatures reste dans Santé) */
const FORME = [[5, 'Épuisé'], [4, 'Fatigué'], [3, 'Moyen'], [1, 'Bien'], [0, 'En forme']]
function FormeQuick({ wb }) {
  const toast = useToast()
  const row = (wb.data || []).find(e => e.day === todayISO()), w = row ? wellNorm(row) : null
  const cur = w && w.fatigue != null ? FORME.reduce((p, q) => Math.abs(q[0] - w.fatigue) < Math.abs(p[0] - w.fatigue) ? q : p)[0] : null
  async function pick(f) {
    try {
      const base = row ? { ...row.data } : { sleep: 3, soreness: 1, mood: 3 }
      const data = { ...base, fatigue: f, v: 2 }
      if (row) await api.journal.update(row.id, { data }); else await api.journal.add({ kind: 'wellbeing', day: todayISO(), data })
      wb.reload(); toast('Forme du jour enregistrée')
    } catch (e) { toast('Enregistrement impossible : ' + e.message) }
  }
  return <div className="glass card">
    <div className="row-gap"><b>Forme du jour</b><span className="spacer" /><a className="small link" href="#/moi/sante?t=forme">Détail</a></div>
    <div className="forme-pick" role="group" aria-label="Forme du jour">{FORME.map(([f, l]) => <button key={f} aria-pressed={cur === f} onClick={() => pick(f)}>{l}</button>)}</div>
    <div className="tiny muted" style={{ marginTop: 6 }}>{cur == null ? 'Un geste suffit : le programme s’adapte (sommeil et courbatures dans le détail).' : cur >= 4 ? 'Séance intense allégée aujourd’hui.' : cur === 3 ? 'Volume réduit d’environ 20 % si la séance est intense.' : 'Programme normal.'}</div>
  </div>
}

/** Séance du jour adaptée par le plan (nuit courte, fatigue, FC au repos) : le coach explique, dans son ton.
 * Apple Intelligence rédige la phrase sur l'iPhone compatible ; sinon une phrase toute prête. */
function CoachAdapt({ d, profile }) {
  const tone = toneOf(profile), [msg, setMsg] = useState(null), [ai, setAi] = useState(false)
  React.useEffect(() => { let off = false
    appleAI().then(a => a && a.available ? appleAIWrite('Tu es le coach Hyrox de l’athlète. Écris 2 phrases maximum, en français, tutoiement, sans chiffres inventés.' + (tone !== 'classique' ? ' ' + TONE_PROMPT[tone] : ''),
      `Séance prévue : ${d.was}. Remplacée aujourd’hui par : ${d.title} (${d.detail || ''}). Raison : ${d.adapted}. Explique ce changement et donne un conseil pour la journée.`) : null)
      .then(t => { if (!off && t && t.trim().length > 20) { setMsg(t.trim()); setAi(true) } }).catch(() => {})
    return () => { off = true } }, [d.adapted, d.title])
  return <div style={{ marginTop: 8, background: '#efe8ff', borderRadius: 14, padding: '8px 10px' }}>
    <div className="tiny" style={{ fontWeight: 700, color: '#5e2bd6' }}>✦ Adaptée par le coach{ai ? ' · Apple Intelligence' : ''}</div>
    <div className="small" style={{ marginTop: 2 }}>{msg || adaptLine(tone, d.was.toLowerCase(), d.title.toLowerCase(), new Date().getDate())}</div>
    <div className="tiny muted" style={{ marginTop: 4 }}>{d.adapted}. Tu te sens bien ? La séance prévue reste dans le plan, onglet Plan.</div>
  </div>
}

/** Accueil : entraînements de l'app Santé en attente de tri (version 2.4) */
function HkBanner() {
  const L = useHkPending(), n = (L.data || []).length
  if (!n) return null
  return <a href="#/moi/import-sante" className="glass card" style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit', borderLeft: '4px solid #ff375f', marginTop: 10 }}>
    <Icon name="heart" size={20} style={{ color: '#ff375f' }} /><span style={{ flex: 1 }}><b>{n} entraînement{n > 1 ? 's' : ''} de l’app Santé</b><div className="small muted">Choisir ceux à ajouter dans Hyrox Coach</div></span><Icon name="chev" size={18} /></a>
}
