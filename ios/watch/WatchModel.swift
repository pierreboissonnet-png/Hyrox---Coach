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

struct WButton: Codable, Hashable, Identifiable { var id: String; var label: String; var tone: String?; var sub: String? }
struct WRelay: Codable, Hashable { var w: String; var s: Double; var T: Double?; var amt: String? }
struct WView: Codable, Hashable {
    var k: String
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
    func name(_ w: String) -> String { (names?[w] ?? nil) ?? w }
}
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

    let workout = WorkoutManager()
    private var endpoint: URL? { UserDefaults.standard.string(forKey: "endpoint").flatMap(URL.init(string:)) }
    private var token: String? { UserDefaults.standard.string(forKey: "token") }
    private var hrBuffer: [(Double, Int)] = []        // (ms, bpm), une mesure par seconde au plus
    private var taps: [[String: Any]] = []
    private var loop: Task<Void, Never>?
    private var hapticTimer: Timer?

    override init() {
        super.init()
        configured = endpoint != nil && token != nil
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
        workout.onHR = { [weak self] v, d in Task { @MainActor in self?.receive(bpm: v, at: d) } }
    }

    // MARK: Configuration (envoyée par l'app iPhone)
    private func store(_ c: [String: Any]) {
        guard let e = c["endpoint"] as? String, let t = c["token"] as? String else { return }
        UserDefaults.standard.set(e, forKey: "endpoint"); UserDefaults.standard.set(t, forKey: "token")
        configured = true
    }
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let ctx = session.receivedApplicationContext
        Task { @MainActor in if !ctx.isEmpty { self.store(ctx) } else { self.askPhone() } }
    }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor in self.store(applicationContext) }
    }
    func askPhone() {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(["want": "config"], replyHandler: { r in Task { @MainActor in self.store(r) } }, errorHandler: nil)
    }

    // MARK: Serveur
    private func call(_ body: [String: Any]) async throws -> [String: Any] {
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

    func loadSessions() async {
        loading = true; defer { loading = false }
        do {
            let r = try await call(["op": "sessions"])
            sessions = (r["sessions"] as? [[String: Any]] ?? []).compactMap { o in
                guard let id = o["id"] as? String else { return nil }
                return WSession(id: id, name: o["name"] as? String ?? "Séance", live: o["live"] as? Bool ?? false, started: o["started"] as? Bool ?? false, slot: o["slot"] as? String)
            }
            error = nil
        } catch { self.error = error.localizedDescription }
    }

    // MARK: Séance
    func start(_ s: WSession?) async {
        current = s; view = nil; slot = s?.slot; hrBuffer = []; taps = []; active = true
        await workout.requestAuthorization()
        do { try await workout.start() } catch { self.error = "Séance impossible : \(error.localizedDescription)" }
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
        WKInterfaceDevice.current().play(.stop)
        active = false
        guard let s = current else { return }
        // Toute la FC de la séance (une mesure par seconde), en lots
        let pts = all.map { [($0.0.timeIntervalSince1970 * 1000).rounded(), $0.1.rounded()] }
        var i = 0
        while i < pts.count {
            let part = Array(pts[i..<min(i + 1500, pts.count)])
            _ = try? await call(["op": "tick", "session_id": s.id, "hr": part])
            i += 1500
        }
        if !taps.isEmpty { await tick() }
        _ = try? await call(["op": "end", "session_id": s.id])
        current = nil; view = nil; bpm = 0
    }

    private func receive(bpm v: Double, at d: Date) {
        let b = Int(v.rounded())
        bpm = b
        let ms = (d.timeIntervalSince1970 * 1000).rounded()
        if let l = hrBuffer.last, abs(l.0 - ms) < 900 { return }
        hrBuffer.append((ms, b))
        if hrBuffer.count > 4000 { hrBuffer.removeFirst(hrBuffer.count - 4000) }
    }

    func tap(_ b: WButton) {
        guard let v = view else { return }
        taps.append(["a": v.k + "|" + b.id, "at": (Date().timeIntervalSince1970 * 1000).rounded()])
        WKInterfaceDevice.current().play(.click)
        Task { await tick(); try? await Task.sleep(nanoseconds: 1_000_000_000); await tick() }
    }

    private var ticking = false
    func tick() async {
        guard let s = current, !ticking else { return }
        ticking = true; defer { ticking = false }
        let sentHR = hrBuffer, sentTaps = taps
        var body: [String: Any] = ["op": "tick", "session_id": s.id, "hr": sentHR.map { [$0.0, Double($0.1)] }]
        if bpm > 0 { body["bpm"] = bpm }
        if !sentTaps.isEmpty { body["taps"] = sentTaps }
        do {
            let r = try await call(body)
            taps.removeFirst(min(sentTaps.count, taps.count))
            if let ok = r["hr_ok"] as? Double { hrBuffer.removeAll { $0.0 <= ok } }
            else if r["started_at"] is NSNull || r["started_at"] == nil { let lim = Date().timeIntervalSince1970 * 1000 - 60_000; hrBuffer.removeAll { $0.0 < lim } }
            if let z = r["zone"] as? Int { zone = z }
            if let sl = r["slot"] as? String { slot = sl }
            if let v = r["view"] as? [String: Any], let data = try? JSONSerialization.data(withJSONObject: v), let w = try? JSONDecoder().decode(WView.self, from: data) {
                if w != view { onNewView(old: view, new: w) }
                view = w
                workout.sendToPhone(["sid": s.id, "name": s.name, "view": v, "bpm": bpm, "zone": zone])
            }
            lastOK = Date(); error = nil
        } catch { self.error = "Hors ligne : les données partiront dès que possible" }
    }

    // MARK: Vibrations (comme les bips du chrono)
    // 5 s avant la fin du relais / de la récup : une tape par seconde ; à zéro : double tape ; mi-relais : tape montante
    private var fired = Set<String>()
    private func onNewView(old: WView?, new: WView) {
        guard let o = old else { return }
        if o.k != new.k { WKInterfaceDevice.current().play(.success) }        // relais ou étape suivante pointé
    }
    private func startHaptics() {
        hapticTimer?.invalidate()
        hapticTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in Task { @MainActor in self?.hapticTick() } }
    }
    private func hapticTick() {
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
}
