// État de la montre : configuration (reçue de l'iPhone), séance choisie, écran du chrono, FC, taps, vibrations.
// Toutes les 3 s, la montre envoie au serveur (fonction watch-live) :
//   · la FC du moment (affichée chez le pointeur avec la zone)
//   · les 3 mesures de la seconde par seconde (cardio de la séance)
//   · les boutons touchés depuis le dernier envoi
// et reçoit l'écran à afficher (publié par le téléphone qui pointe).
import Foundation
import Combine
import WatchConnectivity
import WatchKit
import SwiftUI
import AppIntents
import AVFoundation

struct WButton: Codable, Hashable, Identifiable { var id: String; var label: String; var tone: String?; var sub: String? }
struct WRelay: Codable, Hashable { var w: String; var s: Double; var T: Double?; var amt: String? }
struct WView: Codable, Hashable {
    var k: String
    var since: Double?
    var title: String?
    var sub: String?
    var t0: Double?
    var seg0: Double?
    var segT: Double?
    var countdown: Bool?
    var rel: WRelay?
    var rest: Double?
    var next: String?
    var names: [String: String?]?
    var btn: [WButton]
    var done: Bool?
    var end: Double?
    var pass: Double?   // plan de passage : temps cumulé prévu à la fin du segment (s)
    var gap: Double?    // écart au dernier pointage (s) : + retard, - avance
    var ph: String?     // phase : run, rox, st, rest, trans (encouragements : seulement en course ou en pause)
    var proj: Double?   // projection du temps final (s) : plan total corrigé de l'écart
    var tot: Double?    // temps total prévu par le plan (s)
    func name(_ w: String) -> String { (names?[w] ?? nil) ?? w }
}
/// Encouragement d'un spectateur (mode spectateur) et bandeau affiché
struct WEnc { var id: Int; var name: String; var body: String; var at: Double }
struct EncBanner: Equatable { var title: String; var body: String; var more: String? }
struct WSession: Identifiable, Hashable { var id: String; var name: String; var live: Bool; var started: Bool; var slot: String? }

@MainActor
final class WatchModel: NSObject, ObservableObject, WCSessionDelegate {
    @Published var configured = false
    @Published var sessions: [WSession] = []
    @Published var loading = false
    @Published var error: String?
    @Published var current: WSession?
    @Published var view: WView?
    @Published var bpm: Int = 0
    @Published var zone: Int = 0
    @Published var slot: String?
    @Published var lastOK: Date?
    @Published var active = false
    @Published var pending: String?          // tap envoyé, pas encore confirmé par le téléphone qui pointe
    @Published var offline = false
    @Published var sessionStart: Date?       // début de la séance sur la montre (pour signaler l'absence de cardio)
    @Published var me: String?               // compte relié (affiché sous la liste, pour vérifier le bon compte)
    @Published var ringing: (String, String)?   // réveil en sommeil léger en cours : titre, phrase

    let workout = WorkoutManager()
    let motion = MotionHub()
    private var endpoint: URL? { UserDefaults.standard.string(forKey: "endpoint").flatMap(URL.init(string:)) }
    private var token: String? { UserDefaults.standard.string(forKey: "token") }
    private var hrBuffer: [(Double, Int)] = []        // (ms, bpm), une mesure par seconde au plus
    private var taps: [[String: Any]] = []
    private var loop: Task<Void, Never>?
    private var hapticTimer: Timer?

    /// Pour le bouton Action (NextStepIntent)
    static weak var shared: WatchModel?

    override init() {
        super.init()
        WatchModel.shared = self
        configured = endpoint != nil && token != nil
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
        workout.onHR = { [weak self] v, d in Task { @MainActor in self?.receive(bpm: v, at: d) } }
        workout.onError = { [weak self] m in Task { @MainActor in self?.error = m } }
        SmartAlarm.shared.onRing = { [weak self] r in Task { @MainActor in self?.ringing = r } }
        SmartAlarm.shared.scheduleNext()
    }

    // MARK: Configuration (envoyée par l'app iPhone)
    private func store(_ c: [String: Any]) {
        if let p = c["prefs"] as? [String: Any] { WatchPrefs.restore(p) }
        if let g = c["glance"] as? Data { HXGlance.store(g) }      // complications du cadran
        if let a = c["alarms"] as? [Any] { SmartAlarm.shared.store(a) }   // réveil en sommeil léger
        guard let e = c["endpoint"] as? String, let t = c["token"] as? String else { return }
        UserDefaults.standard.set(e, forKey: "endpoint"); UserDefaults.standard.set(t, forKey: "token")
        configured = true
    }
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let ctx = session.receivedApplicationContext
        Task { @MainActor in
            if !ctx.isEmpty { self.store(ctx) } else { self.askPhone() }
            if WatchPrefs.isSet { WatchPrefs.send() }   // l'iPhone garde une copie des réglages
        }
    }
    /// Mouvements bien arrivés sur l'iPhone : le fichier de la montre peut être supprimé
    nonisolated func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        if error == nil { try? FileManager.default.removeItem(at: fileTransfer.file.fileURL) }
    }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor in self.store(applicationContext) }
    }
    /// Prochaine course et séances du plan, envoyées par l'iPhone pour les complications
    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        if let g = userInfo["glance"] as? Data { HXGlance.store(g) }
        if let a = userInfo["alarms"] as? [Any] { SmartAlarm.shared.store(a) }
    }
    func askPhone() {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(["want": "config"], replyHandler: { r in Task { @MainActor in self.store(r) } }, errorHandler: nil)
    }

    // MARK: Serveur
    /// Appel au serveur. iPhone à portée : la requête passe par l'app iPhone (plus fiable : la montre seule
    /// peut échouer, par ex. « erreur TLS » sur un Wi-Fi d'entreprise ou filtré). Sinon, ou en cas d'échec,
    /// la montre appelle le serveur elle-même (Wi-Fi, 4G).
    private func call(_ body: [String: Any]) async throws -> [String: Any] {
        let s = WCSession.default
        if s.activationState == .activated && s.isReachable {
            do { return try await viaPhone(body) } catch { }
        }
        do { return try await direct(body) }
        catch {
            guard error is URLError else { throw error }
            if s.activationState == .activated && s.isReachable { return try await viaPhone(body) }
            throw NSError(domain: "HX", code: 2, userInfo: [NSLocalizedDescriptionKey: "Réseau de la montre indisponible : rapprochez l'iPhone"])
        }
    }
    private func direct(_ body: [String: Any]) async throws -> [String: Any] {
        guard let url = endpoint, let token else { throw URLError(.userAuthenticationRequired) }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-sync-token")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        req.timeoutInterval = 10
        let (data, resp) = try await URLSession.shared.data(for: req)
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        if let code = (resp as? HTTPURLResponse)?.statusCode, code >= 400 { throw NSError(domain: "HX", code: code, userInfo: [NSLocalizedDescriptionKey: o["error"] as? String ?? "Erreur \(code)"]) }
        return o
    }
    /// Relais par l'iPhone (WatchConnectivity) : l'app iPhone fait l'appel et renvoie la réponse telle quelle
    private func viaPhone(_ body: [String: Any]) async throws -> [String: Any] {
        let data = try JSONSerialization.data(withJSONObject: body)
        return try await withCheckedThrowingContinuation { cont in
            WCSession.default.sendMessageData(data, replyHandler: { reply in
                let o = (try? JSONSerialization.jsonObject(with: reply)) as? [String: Any] ?? [:]
                if let err = o["error"] as? String { cont.resume(throwing: NSError(domain: "HX", code: 1, userInfo: [NSLocalizedDescriptionKey: err])) }
                else { cont.resume(returning: o) }
            }, errorHandler: { cont.resume(throwing: $0) })
        }
    }

    /// Séance générée sur la montre (sans l'iPhone si la montre a le Wi-Fi ou la 4G), puis lancée aussitôt
    func generate(minutes: Int, goal: String, equip: [String]) async -> Bool {
        do {
            let r = try await call(["op": "generate", "minutes": minutes, "goal": goal, "equip": equip])
            if let e = r["error"] as? String { error = e; return false }
            await loadSessions()
            if let id = r["id"] as? String, let s = sessions.first(where: { $0.id == id }) { await start(s) }
            return true
        } catch { self.error = error.localizedDescription; return false }
    }

    func loadSessions() async {
        loading = true; defer { loading = false }
        await flushPending()   // fin de séance restée hors ligne
        retryMotion()
        do {
            let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
            let r = try await call(["op": "sessions", "today": f.string(from: Date())])   // date du jour sur la montre
            if let n = r["me"] as? String { me = n }
            if let t = r["tone"] as? String { UserDefaults.standard.set(t, forKey: "hx.tone") }
            sessions = (r["sessions"] as? [[String: Any]] ?? []).compactMap { o in
                guard let id = o["id"] as? String else { return nil }
                return WSession(id: id, name: o["name"] as? String ?? "Séance", live: o["live"] as? Bool ?? false, started: o["started"] as? Bool ?? false, slot: o["slot"] as? String)
            }
            error = nil
        } catch { self.error = error.localizedDescription }
    }

    /// Suppression d'une séance pas terminée (glisser sur la liste)
    func deleteSession(_ s: WSession) async {
        let before = sessions
        sessions.removeAll { $0.id == s.id }
        do {
            _ = try await call(["op": "delete", "session_id": s.id])
            WKInterfaceDevice.current().play(.success)
            error = nil
        } catch {
            sessions = before
            self.error = "Suppression impossible : " + error.localizedDescription
            WKInterfaceDevice.current().play(.failure)
        }
    }

    // MARK: Séance
    func start(_ s: WSession?) async {
        await flushPending()
        current = s; view = nil; pendingK = nil; pending = nil; slot = s?.slot; hrBuffer = []; taps = []; active = true
        encQueue = []; encDone = []; encBanner = nil; lastBannerAt = nil; lastTapAt = nil
        sessionStart = Date()
        await workout.requestAuthorization()
        if workout.healthDenied { self.error = "Accès Santé refusé : sur la montre, Réglages › Santé › Apps › Hyrox › tout autoriser (ou iPhone › Réglages › Santé › Accès aux données)." }
        do { try await workout.start() } catch { self.error = "Séance impossible : \(error.localizedDescription)" }
        // Bouton Action (Ultra) : pendant la séance, chaque pression = « Relais suivant »
        donateNextStepAction()
        if let s {   // capteurs du poignet : enregistrement (option « Mouvements ») et/ou relais automatiques
            motion.onIntensity = { [weak self] t, v in Task { @MainActor in self?.autoRelayTick(at: t, intensity: v) } }
            motion.start(sessionId: s.id, detect: AutoRelay.enabled)
        }
        auto = AutoRelay()
        WKInterfaceDevice.current().play(.start)
        loop?.cancel()
        loop = Task { [weak self] in
            while !Task.isCancelled {
                await self?.tick()
                try? await Task.sleep(nanoseconds: 3_000_000_000)
            }
        }
        startHaptics()
    }

    func finish() async {
        loop?.cancel(); loop = nil
        hapticTimer?.invalidate(); hapticTimer = nil
        let all = await workout.end()
        // Mouvements enregistrés : envoyés à l'iPhone (transfert garanti, même plus tard), qui les dépose sur le serveur
        if let r = motion.stop(), WCSession.default.activationState == .activated { WCSession.default.transferFile(r.0, metadata: r.1) }
        motion.onIntensity = nil
        WKInterfaceDevice.current().play(.stop)
        active = false
        guard let s = current else { return }
        // Toute la FC de la séance (une mesure par seconde), en lots
        let pts = all.map { [($0.0.timeIntervalSince1970 * 1000).rounded(), $0.1.rounded()] }
        if !taps.isEmpty { await flushTaps(wait: false) }
        // Sans réseau : la FC et les taps restants sont gardés et repartent au prochain lancement de l'app
        UserDefaults.standard.set(["sid": s.id, "hr": pts, "taps": taps], forKey: "pendingUpload")
        current = nil; view = nil; bpm = 0; pending = nil
        await flushPending()
    }

    /// Mouvements pas encore arrivés sur l'iPhone (transfert échoué) : renvoyés
    func retryMotion() {
        let wc = WCSession.default
        guard wc.activationState == .activated else { return }
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("motion", isDirectory: true)
        let busy = Set(wc.outstandingFileTransfers.map { $0.file.fileURL.lastPathComponent })
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] where f.pathExtension == "hxm" && !busy.contains(f.lastPathComponent) {
            // nom : motion-<séance>-<début en ms>.hxm
            var name = f.deletingPathExtension().lastPathComponent
            guard name.hasPrefix("motion-"), let dash = name.lastIndex(of: "-") else { continue }
            let start = Double(name[name.index(after: dash)...]) ?? 0
            name = String(name[name.index(name.startIndex, offsetBy: 7)..<dash])
            wc.transferFile(f, metadata: ["sid": name, "start_ms": start, "zlib": true])
        }
    }

    /// Envoi différé de la fin de séance (montre restée hors ligne)
    func flushPending() async {
        guard let p = UserDefaults.standard.dictionary(forKey: "pendingUpload"), let sid = p["sid"] as? String else { return }
        let pts = p["hr"] as? [[Double]] ?? [], tp = p["taps"] as? [[String: Any]] ?? []
        do {
            if !tp.isEmpty { _ = try await call(["op": "tick", "session_id": sid, "taps": tp]) }
            var i = 0
            while i < pts.count { _ = try await call(["op": "tick", "session_id": sid, "hr": Array(pts[i..<min(i + 1500, pts.count)])]); i += 1500 }
            _ = try? await call(["op": "end", "session_id": sid])
            UserDefaults.standard.removeObject(forKey: "pendingUpload")
        } catch {}
    }

    private func receive(bpm v: Double, at d: Date) {
        let b = Int(v.rounded())
        bpm = b
        let ms = (d.timeIntervalSince1970 * 1000).rounded()
        if let l = hrBuffer.last, abs(l.0 - ms) < 900 { return }
        hrBuffer.append((ms, b))
        if hrBuffer.count > 4000 { hrBuffer.removeFirst(hrBuffer.count - 4000) }
    }

    /// 1re pression du bouton Action : la séance dont le chrono est ouvert, sinon la plus récente du jour, sinon cardio seul
    func startFromActionButton() async {
        await loadSessions()
        await start(sessions.first(where: { $0.live }) ?? sessions.first)
    }

    /// Bouton principal de l'écran (bouton Action de l'Ultra, double tape des doigts)
    func tapPrimary() {
        guard active, let b = view?.btn.first else { WKInterfaceDevice.current().play(.failure); return }
        tap(b)
    }

    /// Tap : l'écran change tout de suite sur la montre (sans attendre le réseau), le tap part immédiatement
    /// et la réponse arrive dès que le téléphone qui pointe l'a appliqué. Hors ligne, il part plus tard
    /// avec son heure exacte, et la montre continue d'afficher temps et objectifs.
    func tap(_ b: WButton, at: Double? = nil) {
        guard let v = view else { return }
        let now = (at ?? Date().timeIntervalSince1970 * 1000).rounded()
        taps.append(["a": v.k + "|" + b.id, "at": now])
        WKInterfaceDevice.current().play(.click)
        lastTapAt = Date(); encBanner = nil
        pending = b.label
        if pendingK == nil { pendingK = v.k }
        pendingUntil = Date().addingTimeInterval(15)
        view = predicted(v, b, at: now)
        if let n = view { voice(n) }
        Task { await flushTaps(wait: true) }
    }
    /// Écran prévu après le tap (remplacé par le vrai dès qu'il arrive)
    private func predicted(_ v: WView, _ b: WButton, at: Double) -> WView {
        var n = v
        let parts = b.id.split(separator: ":").map(String.init), act = parts[0], w = parts.count > 1 ? parts[1] : nil
        n.since = at
        if act == "swap" || act == "rox" || act == "rel" || act == "go", let w {
            let T = v.rel?.T   // même objectif que le relais précédent, à défaut de mieux
            n.rel = WRelay(w: w, s: at, T: T, amt: nil)
            n.seg0 = act == "swap" ? v.seg0 : at
            let o = w == "A" ? "B" : "A"
            n.btn = [WButton(id: "swap:" + o, label: "Relais → " + v.name(o), tone: o, sub: nil)] + v.btn.filter { !$0.id.hasPrefix("swap:") && !$0.id.hasPrefix("rox:") && !$0.id.hasPrefix("rel:") && !$0.id.hasPrefix("go:") }
        } else if act == "start" {
            n.t0 = at; n.seg0 = at; n.title = "C'est parti"; n.btn = [WButton(id: "next", label: "Étape suivante", tone: "plain", sub: offline ? "hors ligne" : nil)]
        } else {
            // fin de segment, sortie d'atelier, étape terminée : nouveau segment qui démarre maintenant
            n.rel = nil; n.seg0 = at; n.segT = nil; n.countdown = nil; n.pass = nil; n.gap = nil; n.title = v.next.map { $0.replacingOccurrences(of: "Ensuite : ", with: "") } ?? "Suivant"; n.sub = nil
            // Hors ligne (ou en attente du pointeur) : on peut continuer à pointer pour suivre son allure ; le serveur
            // applique chaque « Étape suivante » comme le bouton principal de l'écran du moment, puis fusionne avec le partenaire
            n.btn = [WButton(id: "next", label: "Étape suivante", tone: "plain", sub: offline ? "hors ligne" : nil)]
        }
        return n
    }

    private var sendingTaps = false
    func flushTaps(wait: Bool) async {
        guard let s = current, !taps.isEmpty, !sendingTaps else { return }
        sendingTaps = true; defer { sendingTaps = false }
        let sent = taps, k = (sent.last?["a"] as? String)?.split(separator: "|").first.map(String.init)
        var body: [String: Any] = ["op": "tick", "session_id": s.id, "taps": sent]
        if wait, let k { body["wait"] = k }
        if bpm > 0 { body["bpm"] = bpm }
        do {
            let r = try await call(body)
            taps.removeFirst(min(sent.count, taps.count))
            apply(r, s)
        } catch { offline = true; self.error = "Hors ligne : le tap partira dès que possible" }
    }
    /// Nouvel écran reçu du serveur
    private func apply(_ r: [String: Any], _ s: WSession) {
        if let z = r["zone"] as? Int { zone = z }
        if let sl = r["slot"] as? String { slot = sl }
        if let v = r["view"] as? [String: Any], let data = try? JSONSerialization.data(withJSONObject: v), let w = try? JSONDecoder().decode(WView.self, from: data) {
            // Tap pas encore appliqué par le téléphone qui pointe : on garde l'écran prévu (15 s au plus)
            if !taps.isEmpty || (pendingK != nil && w.k == pendingK && Date() < pendingUntil) { }
            else {
                if pendingK == nil, let o = view, o.k != w.k { onNewView(old: o, new: w) }   // changement venu du pointeur
                pendingK = nil; pending = nil; view = w
            }
            voice(w)
            workout.sendToPhone(["sid": s.id, "name": s.name, "view": v, "bpm": bpm, "zone": zone])
        }
        receiveEnc(r); maybeShowEnc()
        lastOK = Date(); error = nil; offline = false
    }
    private var pendingK: String?
    private var pendingUntil = Date()

    private var ticking = false
    func tick() async {
        guard let s = current, !ticking else { return }
        ticking = true; defer { ticking = false }
        if !taps.isEmpty { await flushTaps(wait: false) }
        let sentHR = hrBuffer
        var body: [String: Any] = ["op": "tick", "session_id": s.id, "hr": sentHR.map { [$0.0, Double($0.1)] }]
        if bpm > 0 { body["bpm"] = bpm }
        let acks = encAcks
        body["enc"] = Self.encOn
        if !acks.isEmpty { body["enc_seen"] = acks }
        do {
            let r = try await call(body)
            encAcks.removeAll { acks.contains($0) }
            if let ok = r["hr_ok"] as? Double { hrBuffer.removeAll { $0.0 <= ok } }
            else if r["started_at"] is NSNull || r["started_at"] == nil { let lim = Date().timeIntervalSince1970 * 1000 - 60_000; hrBuffer.removeAll { $0.0 < lim } }
            apply(r, s)
        } catch { offline = true; self.error = "Hors ligne : la séance continue, tout partira à la reconnexion" }
    }

    // MARK: Encouragements des spectateurs (mode spectateur)
    // Reçus avec chaque envoi ; affichés seulement en course ou en pause (le partenaire travaille), jamais pendant l'effort,
    // ni en Roxzone, ni dans les 8 s avant un changement, ni dans les 10 s après un appui. Un bandeau de 5 s toutes les
    // 2 minutes au plus, qui regroupe les messages en attente. Ceux affichés sont renvoyés au serveur (« vu à … »).
    @Published var encBanner: EncBanner?
    private var encQueue: [WEnc] = []
    private var encAcks: [Int] = []
    private var encDone = Set<Int>()
    private var lastTapAt: Date?
    private var lastBannerAt: Date?
    private var encCheck = 0
    static var encOn: Bool { UserDefaults.standard.object(forKey: "encOn") as? Bool ?? true }
    static var encHaptic: Bool { UserDefaults.standard.object(forKey: "encHaptic") as? Bool ?? true }

    private func receiveEnc(_ r: [String: Any]) {
        guard let list = r["enc"] as? [[String: Any]] else { return }
        for o in list {
            guard let id = (o["id"] as? NSNumber)?.intValue else { continue }
            if encDone.contains(id) || encQueue.contains(where: { $0.id == id }) { continue }
            let at = (o["at"] as? NSNumber)?.doubleValue ?? Date().timeIntervalSince1970 * 1000
            encQueue.append(WEnc(id: id, name: o["name"] as? String ?? "", body: o["body"] as? String ?? "", at: at))
        }
    }
    /// Même règle que src/lib/spectate.js (encAllowed)
    private func encAllowed(_ v: WView, now: Double) -> Bool {
        if v.done == true || v.k == "start" || v.t0 == nil { return false }
        if let t = lastTapAt, Date().timeIntervalSince(t) < 10 { return false }
        if pending != nil { return false }
        if let r = v.rel {
            if r.w == slot { return false }
            if let T = r.T, T > 0, r.s / 1000 + T - now <= 8 { return false }
            return true
        }
        if let rest = v.rest, rest / 1000 > now { return true }
        return v.ph == "run" || v.ph == "rest"
    }
    func maybeShowEnc() {
        let nowMs = Date().timeIntervalSince1970 * 1000
        encQueue.removeAll { nowMs - $0.at > 5 * 60_000 }
        guard Self.encOn, !encQueue.isEmpty, encBanner == nil, let v = view else { return }
        if let b = lastBannerAt, Date().timeIntervalSince(b) < 120 { return }
        guard encAllowed(v, now: nowMs / 1000) else { return }
        let list = encQueue
        encQueue = []
        var names: [String] = []
        for e in list where !names.contains(e.name) { names.append(e.name) }
        let more = names.count - 1
        var moreTxt: String? = nil
        if more > 0 { moreTxt = "+ " + names[1] + (more > 1 ? " et \(more - 1) autre" + (more - 1 > 1 ? "s" : "") : "") }
        let banner = EncBanner(title: (names.first ?? "") + " t'encourage", body: list[0].body, more: moreTxt)
        encBanner = banner
        lastBannerAt = Date()
        for e in list { encDone.insert(e.id); encAcks.append(e.id) }
        if Self.encHaptic { WKInterfaceDevice.current().play(.click) }
        Task {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if self.encBanner == banner { self.encBanner = nil }
        }
    }

    // MARK: Vibrations (comme les bips du chrono)
    // 5 s avant la fin du relais / de la récup : une tape par seconde ; à zéro : double tape ; mi-relais : tape montante
    private var fired = Set<String>()
    // MARK: Coach vocal (version 2, réglage « Voix » de la montre) : dans les AirPods reliés à la montre
    private let speech = AVSpeechSynthesizer()
    private var spokenK: String?, spokenTitle: String?
    private func voice(_ w: WView) {
        guard UserDefaults.standard.bool(forKey: "hx.voice"), w.t0 != nil, w.k != spokenK else { return }
        spokenK = w.k
        let title = (w.title ?? "").replacingOccurrences(of: " · ", with: ", ")
        if w.done == true { say("Séance terminée. Bravo !"); return }
        guard title != spokenTitle else { return }
        spokenTitle = title
        let tone = zone >= 5 ? "classique" : (UserDefaults.standard.string(forKey: "hx.tone") ?? "classique")   // garde-fou : zone 5 → ton classique
        var txt = title
        if let T = w.rel?.T ?? w.segT, T > 0 { txt += ", objectif " + Self.spoken(T) }
        if let g = w.gap { txt += ". " + Self.gapLine(tone, g) }
        say(txt)
    }
    private func say(_ t: String) {
        let u = AVSpeechUtterance(string: t); u.voice = AVSpeechSynthesisVoice(language: "fr-FR"); u.rate = 0.52
        speech.speak(u)
    }
    static func spoken(_ s: Double) -> String { let t = Int(s.rounded()), m = t / 60, x = t % 60; return m > 0 ? "\(m) minute\(m > 1 ? "s" : "")" + (x > 0 ? " \(x)" : "") : "\(x) secondes" }
    static func gapLine(_ tone: String, _ sec: Double) -> String {
        let n = Int(abs(sec).rounded())
        if n < 3 { return tone == "sergent" ? "Dans le plan. Ne te repose pas dessus, soldat." : "Dans le plan." }
        if sec < 0 {
            switch tone {
            case "bienveillant": return "\(n) secondes d'avance, très bien."
            case "motivant": return "\(n) secondes d'avance, superbe !"
            case "exigeant": return "\(n) secondes d'avance. Ne relâche pas."
            case "sergent": return "\(n) secondes d'avance. Ne prends pas la grosse tête, soldat."
            default: return "\(n) secondes d'avance."
            }
        }
        switch tone {
        case "bienveillant": return "\(n) secondes de retard, rien de grave. Reprends ton allure."
        case "motivant": return "Allez, \(n) secondes, ça se reprend !"
        case "exigeant": return "\(n) secondes perdues. Remets du rythme, maintenant."
        case "sergent": return "\(n) secondes ! Tu te promènes ? Lève les genoux, soldat !"
        default: return "\(n) secondes de retard."
        }
    }

    private func onNewView(old: WView?, new: WView) {
        guard let o = old else { return }
        if o.k != new.k { WKInterfaceDevice.current().play(.success) }        // relais ou étape suivante pointé
    }
    private func startHaptics() {
        hapticTimer?.invalidate()
        hapticTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in Task { @MainActor in self?.hapticTick() } }
    }
    private func hapticTick() {
        encCheck += 1
        if encCheck % 4 == 0 { maybeShowEnc() }   // une fois par seconde
        guard let v = view else { return }
        let now = Date().timeIntervalSince1970
        func cue(_ key: String, end: Double, total: Double?, mid: Bool) {
            let left = end - now
            if left <= 5.2 && left > 0 { let k = key + "-" + String(Int(left.rounded(.up))); if !fired.contains(k) { fired.insert(k); WKInterfaceDevice.current().play(.click) } }
            if left <= 0 && left > -1.5 { let k = key + "-0"; if !fired.contains(k) { fired.insert(k); WKInterfaceDevice.current().play(.notification) } }   // c'est l'heure du changement
            if mid, let T = total, T >= 20 { let m = end - T / 2; if now >= m && now < m + 1 { let k = key + "-mid"; if !fired.contains(k) { fired.insert(k); WKInterfaceDevice.current().play(.directionUp) } } }
        }
        if let r = v.rel, let T = r.T, T > 0 { cue("rel\(Int(r.s))", end: r.s / 1000 + T, total: T, mid: true) }
        if let rest = v.rest { cue("rest\(Int(rest))", end: rest / 1000, total: nil, mid: false) }
        if v.countdown == true, let s0 = v.seg0, let T = v.segT { cue("auto\(Int(s0))", end: s0 / 1000 + T, total: T, mid: true) }
        if fired.count > 400 { fired.removeAll() }
    }

    // MARK: Relais automatiques (option « Relais auto ») : détection par les mouvements du poignet
    // Pendant le relais du partenaire, si j'ai d'abord récupéré (poignet calme quelques secondes) puis que je repars
    // franchement pendant 4 s, la montre pointe « Relais → moi », à l'heure où l'effort a commencé.
    // Le clic reste possible à tout moment ; seuls les changements de relais sont automatiques.
    var auto = AutoRelay()
    private func autoRelayTick(at t: Double, intensity v: Double) {
        guard AutoRelay.enabled, let view, let me = slot, let rel = view.rel, rel.w != me,
              let b = view.btn.first(where: { $0.id == "swap:" + me }) else { auto.reset(); return }
        if let at = auto.feed(relayStart: rel.s / 1000, t: t, v: v) {
            WKInterfaceDevice.current().play(.notification)
            tap(b, at: at * 1000)
        }
    }
}

/// Réglages de la montre (Mouvements, Relais auto, Encouragements, Vibrer) recopiés sur l'iPhone :
/// une mise à jour qui réinstalle l'app montre efface ses données, l'iPhone les lui rend alors au démarrage.
enum WatchPrefs {
    static let keys = [MotionRecorder.enabledKey, AutoRelay.key, "encOn", "encHaptic", "hx.bg", "hx.proj", "hx.voice"]
    private static let setKey = "hx.prefs.set"
    static var isSet: Bool { UserDefaults.standard.bool(forKey: setKey) }
    static func snapshot() -> [String: Any] {
        var r: [String: Any] = [:]
        for k in keys {
            if let v = UserDefaults.standard.object(forKey: k) as? Bool { r[k] = v }
            else if let v = UserDefaults.standard.string(forKey: k) { r[k] = v }
        }
        return r
    }
    /// Après un changement fait sur la montre
    static func changed() { UserDefaults.standard.set(true, forKey: setKey); send() }
    static func send() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        WCSession.default.transferUserInfo(["prefs": snapshot()])
    }
    /// Réglages gardés par l'iPhone : appliqués seulement si la montre n'en a pas (app fraîchement installée)
    static func restore(_ p: [String: Any]) {
        guard !isSet, !p.isEmpty else { return }
        for k in keys {
            if let v = p[k] as? Bool { UserDefaults.standard.set(v, forKey: k) }
            else if let v = p[k] as? String { UserDefaults.standard.set(v, forKey: k) }
        }
        UserDefaults.standard.set(true, forKey: setKey)
    }
}
