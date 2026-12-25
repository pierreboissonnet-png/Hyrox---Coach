// Hyrox Coach sur Apple Watch : choisir la séance, suivre le chrono, pointer les relais, FC en direct.
import SwiftUI
import WatchKit

/// watchOS relance l'app pour une session « réveil » programmée : SmartAlarm décide si elle doit encore sonner
final class HXWatchDelegate: NSObject, WKApplicationDelegate {
    func handle(_ extendedRuntimeSession: WKExtendedRuntimeSession) { SmartAlarm.shared.adopt(extendedRuntimeSession) }
}

@main
struct HyroxWatchApp: App {
    @WKApplicationDelegateAdaptor(HXWatchDelegate.self) private var delegate
    @StateObject private var model = WatchModel()
    var body: some Scene {
        WindowGroup {
            RootView().environmentObject(model)
        }
    }
}

let zoneColors: [Color] = [.gray, Color(red: 0.04, green: 0.52, blue: 1), .green, .orange, .red]
let zoneNames = ["Récup", "Endurance", "Tempo", "Seuil", "Max"]
func toneColor(_ t: String?) -> Color {
    switch t { case "A": return .orange; case "B": return Color(red: 0.04, green: 0.52, blue: 1); case "red": return .red; case "green": return .green; default: return Color(white: 0.22) }
}
func mmss(_ s: Double) -> String {
    let v = Int(max(0, s).rounded(.down))
    return v >= 3600 ? String(format: "%d:%02d:%02d", v / 3600, v / 60 % 60, v % 60) : String(format: "%d:%02d", v / 60, v % 60)
}

struct RootView: View {
    @EnvironmentObject var m: WatchModel
    var body: some View {
        if let r = m.ringing { AlarmRingView(title: r.0, phrase: r.1) }
        else if !m.configured { SetupView() }
        else if m.active { LiveTabs() }
        else { SessionListView() }
    }
}

/// Réveil en sommeil léger : « Debout » arrête, « 5 min » relance la vibration plus tard
struct AlarmRingView: View {
    let title: String
    let phrase: String
    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                Text("⏰ Réveil").font(.headline).foregroundStyle(.orange)
                Text(Date(), style: .time).font(.system(size: 40, weight: .bold)).monospacedDigit()
                Text(title).font(.title3.weight(.heavy)).multilineTextAlignment(.center)
                if !phrase.isEmpty { Text(phrase).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                HStack {
                    Button("5 min") { SmartAlarm.shared.snooze() }
                    Button("Debout") { SmartAlarm.shared.stop() }.tint(.orange).buttonStyle(.borderedProminent)
                }
            }
        }
    }
}

struct SetupView: View {
    @EnvironmentObject var m: WatchModel
    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Image(systemName: "iphone").font(.title2)
                Text("Ouvrez Hyrox Coach sur l'iPhone").font(.headline).multilineTextAlignment(.center)
                Text("Connectez-vous et activez la synchro Santé : la montre reçoit alors votre accès.").font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("Réessayer") { m.askPhone() }
            }
        }
    }
}

struct SessionListView: View {
    @EnvironmentObject var m: WatchModel
    @Environment(\.scenePhase) private var phase
    @State private var toDelete: WSession?
    var body: some View {
        NavigationStack {
            List {
                if m.loading && m.sessions.isEmpty { ProgressView() }
                ForEach(m.sessions) { s in
                    Button { Task { await m.start(s) } } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.name).font(.headline).lineLimit(2)
                            HStack(spacing: 4) {
                                if s.live { Circle().fill(.green).frame(width: 7, height: 7); Text("Chrono ouvert").font(.caption2).foregroundStyle(.green) }
                                else { Text(s.started ? "En cours" : "À venir").font(.caption2).foregroundStyle(.secondary) }
                            }
                        }
                    }
                    // Glisser vers la gauche : croix rouge pour supprimer la séance (confirmation demandée)
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button { toDelete = s } label: { Image(systemName: "xmark") }.tint(.red)
                    }
                }
                if !m.loading && m.sessions.isEmpty { Text("Aucune séance aujourd'hui. Créez-la dans l'app, puis ouvrez son chrono.").font(.footnote).foregroundStyle(.secondary) }
                Button { Task { await m.start(nil) } } label: { Label("Cardio seul", systemImage: "heart") }
                NavigationLink { GenerateView() } label: { Label("Générer une séance", systemImage: "sparkles") }
                NavigationLink { SettingsView() } label: { Label("Réglages", systemImage: "gearshape") }
                if let e = m.error { Text(e).font(.caption2).foregroundStyle(.red) }
                if let me = m.me { Text("Compte : " + me).font(.caption2).foregroundStyle(.secondary) }
            }
            .navigationTitle("Hyrox")
            .refreshable { await m.loadSessions() }
            .task { await m.loadSessions() }
            // Retour sur l'app (elle reste en mémoire) : liste rechargée, jamais celle de la dernière ouverture
            .onChange(of: phase) { _, p in if p == .active { Task { await m.loadSessions() } } }
            .confirmationDialog(toDelete.map { "Supprimer « \($0.name) » ?" } ?? "", isPresented: Binding(get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }), titleVisibility: .visible) {
                Button("Supprimer", role: .destructive) { if let s = toDelete { Task { await m.deleteSession(s) } }; toDelete = nil }
                Button("Annuler", role: .cancel) { toDelete = nil }
            } message: { Text(toDelete?.started == true ? "Les temps déjà pointés seront perdus." : "La séance sera retirée de l'app.") }
        }
    }
}

/// Générer une séance directement sur la montre : durée, objectif, matériel ; la séance démarre aussitôt
struct GenerateView: View {
    @EnvironmentObject var m: WatchModel
    @AppStorage("hx.gen.minutes") private var minutes = 30
    @AppStorage("hx.gen.goal") private var goal = "simu"
    @AppStorage("hx.gen.equip") private var equip = "ski,wb,kb"
    @State private var busy = false
    private let items: [(String, String)] = [("ski", "SkiErg"), ("row", "Rameur"), ("wb", "Wall ball"), ("kb", "Kettlebell"), ("sled", "Sled"), ("sandbag", "Sac lesté"), ("bike", "Vélo")]
    var body: some View {
        List {
            Picker("Durée", selection: $minutes) { ForEach([20, 30, 45, 60], id: \.self) { Text("\($0) min").tag($0) } }
            Picker("Objectif", selection: $goal) { Text("Simulation").tag("simu"); Text("Cardio").tag("cardio"); Text("Force").tag("force"); Text("Points faibles").tag("faibles") }
            Section("Matériel") {
                ForEach(items, id: \.0) { it in
                    Toggle(it.1, isOn: Binding(get: { equip.split(separator: ",").contains(Substring(it.0)) },
                                               set: { on in var s = Set(equip.split(separator: ",").map(String.init)); if on { s.insert(it.0) } else { s.remove(it.0) }; equip = s.sorted().joined(separator: ",") }))
                }
            }
            Button { busy = true; Task { _ = await m.generate(minutes: minutes, goal: goal, equip: equip.split(separator: ",").map(String.init)); busy = false } } label: {
                Label(busy ? "Création…" : "Créer et démarrer", systemImage: "play.fill")
            }.disabled(busy).tint(.orange)
            if let e = m.error { Text(e).font(.caption2).foregroundStyle(.red) }
        }
        .navigationTitle("Générer")
    }
}

/// Réglages de la montre, rangés par thème (recopiés sur l'iPhone : rendus après une réinstallation)
struct SettingsView: View {
    @AppStorage("hx.bg") private var bg = "cardio"
    @AppStorage("hx.proj") private var proj = false
    @AppStorage("hx.voice") private var voice = false
    @AppStorage(AutoRelay.key) private var auto = false
    @AppStorage("encOn") private var enc = true
    @AppStorage("encHaptic") private var haptic = true
    // Lus directement dans les réglages : la vue suit aussi ceux rendus par l'iPhone après une réinstallation
    @AppStorage(MotionRecorder.enabledKey) private var motion = false
    var body: some View {
        List {
            Section {
                Picker("Couleur du fond", selection: $bg) {
                    Text("Cardio").tag("cardio")
                    Text("Objectif").tag("objectif")
                    Text("Aucune").tag("aucune")
                }
                .pickerStyle(.navigationLink)
            } header: { Text("Fond d'écran") } footer: {
                Text(bg == "cardio" ? "Couleur de votre zone cardio." : bg == "objectif" ? "Vert en avance, rouge en retard, gris dans le plan." : "Fond noir.")
            }
            Section {
                Toggle("Arrivée estimée", isOn: $proj)
                Toggle("Coach vocal", isOn: $voice)
            } header: { Text("Pendant la séance") } footer: {
                Text("Arrivée estimée : temps final projeté d'après le plan. Coach vocal : étapes et écart au plan dans les AirPods, dans le ton choisi sur le téléphone.")
            }
            Section {
                Toggle("Relais auto", isOn: $auto)
            } header: { Text("Duo") } footer: {
                Text("Quand vous repartez après votre récupération, la montre pointe le relais toute seule. Le clic reste possible.")
            }
            Section {
                Toggle("Encouragements", isOn: $enc)
                if enc { Toggle("Vibrer", isOn: $haptic) }
            } header: { Text("Spectateurs") } footer: {
                Text("Les mots de vos spectateurs s'affichent 5 s, en course ou pendant votre pause, jamais pendant l'effort.")
            }
            Section {
                Toggle("Mouvements", isOn: $motion)
            } header: { Text("Données") } footer: {
                Text("Enregistre les gestes du poignet pendant les séances pointées, pour apprendre à reconnaître les exercices. Privé, comme le cardio.")
            }
        }
        .navigationTitle("Réglages")
        .onChange(of: bg) { _, _ in WatchPrefs.changed() }
        .onChange(of: proj) { _, _ in WatchPrefs.changed() }
        .onChange(of: voice) { _, _ in WatchPrefs.changed() }
        .onChange(of: auto) { _, _ in WatchPrefs.changed() }
        .onChange(of: enc) { _, _ in WatchPrefs.changed() }
        .onChange(of: haptic) { _, _ in WatchPrefs.changed() }
        .onChange(of: motion) { _, _ in WatchPrefs.changed() }
    }
}

struct LiveTabs: View {
    @EnvironmentObject var m: WatchModel
    @State private var tab = 1
    var body: some View {
        TabView(selection: $tab) {
            ControlsView().tag(0)
            LiveScreen().tag(1)
        }
        .tabViewStyle(.page)
    }
}

struct ControlsView: View {
    @EnvironmentObject var m: WatchModel
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text(m.current?.name ?? "Cardio seul").font(.headline).lineLimit(2).multilineTextAlignment(.center)
                // Autres boutons du chrono (Sortie atelier, Pause…) : ici sur toutes les montres
                if let v = m.view, v.btn.count > 1 {
                    ForEach(v.btn.dropFirst()) { b in
                        Button { m.tap(b) } label: { Text(b.label).font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity) }
                            .tint(toneColor(b.tone)).buttonStyle(.borderedProminent)
                    }
                }
                Button(role: .destructive) { Task { await m.finish() } } label: { Label("Terminer", systemImage: "xmark") }
                    .tint(.red)
                Text("Enregistré dans Activité (renforcement fonctionnel)").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                if let e = m.error { Text(e).font(.caption2).foregroundStyle(.red).multilineTextAlignment(.center) }
                if m.bpm == 0 {
                    Text("Pas de cardio ? Réglages › Santé › Apps › Hyrox : tout autoriser. Et ne lancez pas une autre app d'exercice en même temps.").font(.caption2).foregroundStyle(.orange).multilineTextAlignment(.center)
                }
            }
        }
    }
}

/// Taille d'écran : 1 sur Ultra (205 pt de large), ~0,86 sur 41 mm, 0,8 sur 40 mm
let screenW = WKInterfaceDevice.current().screenBounds.width
let ks = min(1.0, max(0.8, screenW / 205))
let small = screenW < 190

/// Écran principal pendant la séance (voir les maquettes : relais, changement, récup).
/// Tout tient sans défiler : le bouton principal reste en bas ; les autres boutons sont en dessous
/// sur les grandes montres, et sur l'écran de gauche (glisser) sur les petites.
struct LiveScreen: View {
    @EnvironmentObject var m: WatchModel
    @AppStorage("hx.bg") private var bgMode = "cardio"
    @AppStorage("hx.proj") private var showProj = false
    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.5)) { ctx in
            let now = ctx.date.timeIntervalSince1970
            let bg = bgColor(m.view, now: now)
            VStack(alignment: .leading, spacing: small ? 2 : 4) {
                if let v = m.view { content(v, now: now) }
                else {
                    Text(m.current == nil ? "Cardio" : "En attente du chrono…").font(.system(size: 16 * ks, weight: .semibold))
                    if m.current != nil { Text("Ouvrez le chrono de la séance sur le téléphone qui pointe.").font(.system(size: 12 * ks)).foregroundStyle(.secondary) }
                    hrRow
                    Spacer(minLength: 0)
                }
                if let p = m.pending { Label(p + (m.offline ? " · hors ligne" : " · envoyé"), systemImage: m.offline ? "icloud.slash" : "checkmark.circle").font(.system(size: 11 * ks)).foregroundStyle(m.offline ? .orange : .green).lineLimit(1) }
                else if m.offline { Label("Hors ligne · tout est gardé", systemImage: "icloud.slash").font(.system(size: 11 * ks)).foregroundStyle(.orange).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .background(bg.ignoresSafeArea().animation(.easeInOut(duration: 0.6), value: bg))
        }
    }

    /// Écart au plan en direct (s) : avance (−) / retard (+), en comptant le dépassement de l'objectif en cours
    func livePlan(_ v: WView, now: Double) -> Double? {
        let e: Double? = v.seg0.map { now - $0 / 1000 }
        let target = v.segT ?? 0
        let over = (e != nil && target > 0) ? max(0, e! - target) : 0
        if let g = v.gap { return g + over }
        return (e != nil && target > 0) ? over : nil
    }
    /// Fond de l'écran : couleur de la zone cardio, ou vert / gris / rouge selon l'écart au plan (réglage de la montre)
    func bgColor(_ v: WView?, now: Double) -> Color {
        guard let v, v.t0 != nil, v.done != true, m.encBanner == nil else { return .black }
        if bgMode == "cardio" {
            guard m.bpm > 0, m.zone > 0 else { return .black }
            let C = [Color(red: 0.25, green: 0.26, blue: 0.3), Color(red: 0.08, green: 0.27, blue: 0.56), Color(red: 0.09, green: 0.42, blue: 0.21), Color(red: 0.62, green: 0.28, blue: 0), Color(red: 0.58, green: 0.1, blue: 0.1)]
            return C[min(4, max(0, m.zone - 1))]
        }
        if bgMode == "objectif", let p = livePlan(v, now: now) {
            if p < -5 { return Color(red: 0.08, green: 0.37, blue: 0.19) }
            if p > 5 { return Color(red: 0.56, green: 0.1, blue: 0.1) }
            return Color(red: 0.22, green: 0.23, blue: 0.26)
        }
        return .black
    }

    @ViewBuilder func content(_ v: WView, now: Double) -> some View {
        let total = v.t0.map { now - $0 / 1000 } ?? 0
        let relMine = v.rel != nil && v.rel?.w == m.slot
        let tint: Color = v.rel != nil ? toneColor(v.rel?.w) : .green
        let big = 40 * ks
        // En haut à droite, l'heure de la montre : le titre s'arrête avant, le temps total passe sur la ligne de la FC
        Text(v.title ?? "").font(.system(size: 15 * ks, weight: .bold)).foregroundStyle(tint).lineLimit(1).minimumScaleFactor(0.7)
            .padding(.trailing, 62 * ks)
        if let e = m.encBanner { encView(e) }
        if let r = v.rel {
            let e = now - r.s / 1000
            Text(relMine ? "À toi\(r.amt.map { " · " + $0 } ?? "")" : "\(v.name(r.w))\(r.amt.map { " · " + $0 } ?? "")").font(.system(size: 12 * ks)).foregroundStyle(.secondary).lineLimit(1)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(mmss(e)).font(.system(size: big, weight: .heavy).monospacedDigit())
                if let T = r.T, T > 0 { Text("/ " + mmss(T)).font(.system(size: 13 * ks)).foregroundStyle(.secondary) }
            }
            if let T = r.T, T > 0 {
                let left = T - e
                if left <= 5 && left > -2 { Text(left > 0 ? "Changement dans \(Int(left.rounded(.up)))" : "Changement !").font(.system(size: 14 * ks, weight: .bold)).foregroundStyle(.orange) }
                else { ProgressView(value: min(1, max(0, e / T))).tint(tint) }
            }
        } else if let rest = v.rest, rest / 1000 > now {
            Text("Récup").font(.system(size: 12 * ks)).foregroundStyle(.green)
            Text(mmss(rest / 1000 - now)).font(.system(size: big, weight: .heavy).monospacedDigit())
        } else if let s0 = v.seg0 {
            let e = now - s0 / 1000
            if v.countdown == true, let T = v.segT { Text(mmss(T - e)).font(.system(size: big, weight: .heavy).monospacedDigit()) }
            else {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(mmss(e)).font(.system(size: 36 * ks, weight: .heavy).monospacedDigit())
                    if let T = v.segT, T > 0 { Text("/ " + mmss(T)).font(.system(size: 13 * ks)).foregroundStyle(.secondary) }
                }
            }
        }
        let shownTotal: Double? = v.t0 == nil ? nil : (v.done == true ? (v.end ?? 0) / 1000 - (v.t0 ?? 0) / 1000 : total)
        hrLine(total: shownTotal)
        let two = !small && v.btn.count >= 2
        if m.encBanner == nil, v.t0 != nil, v.done != true, (v.segT ?? 0) > 0 || v.gap != nil { planLine(v, now: now) }
        if showProj, !small, m.encBanner == nil, v.done != true, let tot = v.tot, tot > 0 {
            let p = tot + (livePlan(v, now: now) ?? 0)
            Text("Arrivée estimée " + hms(p)).font(.system(size: 12 * ks, weight: .semibold).monospacedDigit()).foregroundStyle(.secondary).lineLimit(1)
        }
        if !two, !small, m.encBanner == nil, let n = v.next { Text(n).font(.system(size: 11 * ks)).foregroundStyle(.secondary).lineLimit(1) }
        Spacer(minLength: 0)
        // Deux boutons (ex. « Départ Laurent » / « Départ Pierre ») : côte à côte, le principal plus large
        if two {
            HStack(spacing: 6) {
                actionButton(v.btn[0], primary: true, compact: true).frame(maxWidth: .infinity).layoutPriority(1)
                actionButton(v.btn[1], primary: false, compact: true).frame(maxWidth: .infinity)
            }
        } else if let b = v.btn.first { actionButton(b, primary: true) }
    }

    @ViewBuilder func actionButton(_ b: WButton, primary: Bool, compact: Bool = false) -> some View {
        let btn = Button { m.tap(b) } label: {
            VStack(spacing: 0) {
                Text(b.label).font(.system(size: (primary ? 16 : 14) * ks, weight: .bold)).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.6)
                if primary, !small, !compact, let s = b.sub { Text(s).font(.system(size: 10 * ks)).opacity(0.75).lineLimit(1) }
            }.frame(maxWidth: .infinity)
        }
        .tint(toneColor(b.tone))
        .buttonStyle(.borderedProminent)
        // Double tape des doigts (Series 9, Ultra 2 et plus récentes) = bouton principal
        if primary {
            if #available(watchOS 11.0, *) { btn.handGestureShortcut(.primaryAction) } else { btn }
        } else { btn }
    }

    var hrRow: some View { hrLine(total: nil) }
    /// Encouragement d'un spectateur : bandeau discret de 5 s (ne cache ni le chrono ni les boutons)
    func encView(_ e: EncBanner) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            (Text("💪 ") + Text(e.title).foregroundColor(.orange).bold()).font(.system(size: 12 * ks)).lineLimit(1)
            if !e.body.isEmpty { Text(e.body).font(.system(size: 12 * ks)).lineLimit(small ? 1 : 2) }
            if !small, let more = e.more { Text(more).font(.system(size: 11 * ks)).foregroundStyle(.secondary).lineLimit(1) }
        }
        .padding(.leading, 8).padding(.trailing, 6).padding(.vertical, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color.orange.opacity(0.18)))
        .overlay(alignment: .leading) { RoundedRectangle(cornerRadius: 2).fill(Color.orange).frame(width: 3) }
        .transition(.opacity)
    }
    /// Plan de passage : « Prévu 11:19 » (fin du segment) et l'écart au dernier pointage
    /// Écarts EN DIRECT : « Plan » = avance/retard sur le temps total prévu ; « Exo » = segment en cours (tour, Rox, atelier)
    /// par rapport à son objectif (−0:12 = encore 12 s dans l'objectif, +0:05 = 5 s au-delà). On peut être en retard
    /// sur l'exercice et en avance sur le plan, ou l'inverse. Le temps total prévu à la fin du segment suit en gris.
    func planLine(_ v: WView, now: Double) -> some View {
        let e: Double? = v.seg0.map { now - $0 / 1000 }
        let target: Double = v.segT ?? 0
        var exo: Double? = nil
        if let e, target > 0 { exo = e - target }
        let over: Double = max(0, exo ?? 0)
        var plan: Double? = nil
        if let g = v.gap { plan = g + over } else if exo != nil { plan = over }
        return HStack(spacing: 6) {
            if let plan { Text("Plan " + signed(plan)).foregroundStyle(plan > 0.5 ? Color.orange : Color.green) }
            if let exo { Text("Exo " + signed(exo)).foregroundStyle(exo > 0 ? Color.orange : Color.green) }
            if !small, let p = v.pass, p > 0 { Text(mmss(p)).foregroundStyle(.secondary) }
        }
        .font(.system(size: 12 * ks, weight: .semibold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
    }
    func hms(_ x: Double) -> String {
        let t = Int(max(0, x).rounded()); let h = t / 3600, mn = (t % 3600) / 60, sc = t % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, mn, sc) : String(format: "%d:%02d", mn, sc)
    }
    func signed(_ x: Double) -> String {
        let sign = x > 0.5 ? "+" : (x < -0.5 ? "−" : "±")
        return sign + mmss(abs(x))
    }
    func hrLine(total: Double?) -> some View {
        HStack(spacing: 6) {
            Text(m.bpm > 0 ? "\(m.bpm)" : "--").font(.system(size: 26 * ks, weight: .heavy).monospacedDigit()).foregroundStyle(m.zone > 0 && bgMode != "cardio" ? zoneColors[m.zone - 1] : .primary)
            VStack(alignment: .leading, spacing: 0) {
                if m.bpm == 0, let st = m.sessionStart, Date().timeIntervalSince(st) > 20 {
                    // Pas de cardio après 20 s : accès Santé refusé, ou une autre app d'exercice tourne en même temps
                    Text("♥ pas de cardio").font(.system(size: 12 * ks, weight: .bold)).foregroundStyle(.orange)
                } else {
                    Text(m.zone > 0 ? "♥ Zone \(m.zone)" : "♥").font(.system(size: 12 * ks, weight: .bold)).foregroundStyle(m.zone > 0 ? zoneColors[m.zone - 1] : .secondary)
                }
                if m.zone > 0, !small { Text(zoneNames[m.zone - 1]).font(.system(size: 11 * ks)).foregroundStyle(.secondary) }
            }
            Spacer()
            if let total { Text(mmss(total)).font(.system(size: 15 * ks, weight: .semibold).monospacedDigit()).foregroundStyle(.secondary) }   // temps total de la séance
            else {
                HStack(alignment: .bottom, spacing: 2) {
                    ForEach(1...5, id: \.self) { z in RoundedRectangle(cornerRadius: 2).fill(z == m.zone ? zoneColors[z - 1] : Color(white: 0.25)).frame(width: 5 * ks, height: CGFloat(5 + z * 3) * ks) }
                }
            }
        }
    }
}
