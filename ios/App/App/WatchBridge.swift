// Lien iPhone ↔ Apple Watch.
//  · Transmet à la montre l'adresse du serveur et le jeton personnel : elle parle ensuite seule au serveur
//    (par l'iPhone, le Wi-Fi ou la 4G), même si l'app iPhone est fermée.
//  · Reçoit la séance « miroir » lancée par la montre (watchOS 10) : l'iPhone est réveillé en arrière-plan
//    et met à jour la Live Activity (écran verrouillé, Dynamic Island) avec l'écran et la FC envoyés par la montre.
import Foundation
import WatchConnectivity
import HealthKit

final class WatchBridge: NSObject, WCSessionDelegate, HKWorkoutSessionDelegate {
    static let shared = WatchBridge()
    private var mirrored: HKWorkoutSession?

    func activate() {
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
        Task { await self.uploadMotion() }
        HealthSync.shared.store.workoutSessionMirroringStartHandler = { [weak self] session in
            guard let self else { return }
            session.delegate = self
            self.mirrored = session
        }
        HXLive.onView = { sid, view in LiveActivityManager.shared.update(sid: sid, name: "Séance", view: view, bpm: 0, zone: 0) }
    }

    private var config: [String: Any]? {
        guard let e = HXLive.endpoint, let t = HXLive.token else { return nil }
        var c: [String: Any] = ["endpoint": e.absoluteString, "token": t]
        if let p = UserDefaults.standard.dictionary(forKey: "hx.watch.prefs") { c["prefs"] = p }
        if let g = HXGlance.defaults.data(forKey: HXGlance.key) { c["glance"] = g }
        if let a = UserDefaults.standard.array(forKey: "hx.alarms") { c["alarms"] = a }
        return c
    }
    /// À appeler dès que la synchro Santé est configurée (nouveau jeton)
    func pushConfig() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isPaired, let c = config else { return }
        try? WCSession.default.updateApplicationContext(c)
    }
    /// Widgets de la montre (complications) : la montre range ces données dans son propre App Group.
    /// Si une complication Hyrox est sur le cadran, le transfert prioritaire réveille l'app montre (budget limité par jour).
    func sendGlance(_ data: Data) {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isPaired, WCSession.default.isWatchAppInstalled else { return }
        let s = WCSession.default
        for t in s.outstandingUserInfoTransfers where t.userInfo["glance"] != nil { t.cancel() }   // seule la dernière version compte
        if s.isComplicationEnabled && s.remainingComplicationUserInfoTransfers > 0 { s.transferCurrentComplicationUserInfo(["glance": data]) }
        else { s.transferUserInfo(["glance": data]) }
        pushConfig()
    }
    /// Réveil : sonneries des prochains jours, pour le réveil en sommeil léger de la montre
    func sendAlarms(_ list: [[String: Any]]) {
        UserDefaults.standard.set(list, forKey: "hx.alarms")
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isPaired, WCSession.default.isWatchAppInstalled else { return }
        let s = WCSession.default
        for t in s.outstandingUserInfoTransfers where t.userInfo["alarms"] != nil { t.cancel() }
        s.transferUserInfo(["alarms": list])
        pushConfig()
    }
    var status: [String: Any] {
        guard WCSession.isSupported() else { return ["supported": false] }
        let s = WCSession.default
        return ["supported": true, "paired": s.isPaired, "installed": s.isWatchAppInstalled, "reachable": s.isReachable, "configured": config != nil]
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) { if activationState == .activated { pushConfig() } }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    func sessionWatchStateDidChange(_ session: WCSession) { pushConfig() }
    /// Réglages de la montre (Mouvements, Relais auto…) : copie gardée ici, rendue à la montre après une réinstallation
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        guard let p = userInfo["prefs"] as? [String: Any] else { return }
        UserDefaults.standard.set(p, forKey: "hx.watch.prefs")
        pushConfig()
    }
    /// La montre demande la configuration (première ouverture)
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) { replyHandler(config ?? [:]) }
    /// La montre passe par l'iPhone pour joindre le serveur (watch-live) : on relaie la requête telle quelle
    func session(_ session: WCSession, didReceiveMessageData messageData: Data, replyHandler: @escaping (Data) -> Void) {
        let fail: (String) -> Void = { msg in replyHandler((try? JSONSerialization.data(withJSONObject: ["error": msg])) ?? Data()) }
        guard let url = HXLive.endpoint, let token = HXLive.token else { fail("Ouvrez Hyrox Coach sur l'iPhone et activez la synchro Santé"); return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-sync-token")
        req.httpBody = messageData
        req.timeoutInterval = 12
        URLSession.shared.dataTask(with: req) { data, _, error in
            if let data, !data.isEmpty { replyHandler(data) } else { fail("iPhone : " + (error?.localizedDescription ?? "réseau indisponible")) }
        }.resume()
    }

    // MARK: Mouvements du poignet (montre → iPhone → serveur, fonction « motion-upload »)
    private var motionDir: URL {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("motion", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    /// Fichier reçu de la montre : copié tout de suite (le système le supprime au retour), puis envoyé au serveur
    func session(_ session: WCSession, didReceive file: WCSessionFile) {
        let dest = motionDir.appendingPathComponent(file.fileURL.lastPathComponent)
        try? FileManager.default.removeItem(at: dest)
        guard (try? FileManager.default.copyItem(at: file.fileURL, to: dest)) != nil else { return }
        if let meta = file.metadata, let j = try? JSONSerialization.data(withJSONObject: meta) { try? j.write(to: dest.appendingPathExtension("json")) }
        Task { await uploadMotion() }
    }
    /// Envoie au serveur les enregistrements en attente (aussi relancé à chaque ouverture de l'app)
    func uploadMotion() async {
        guard let base = UserDefaults.standard.string(forKey: "hx.health.endpoint"), let url = URL(string: base.replacingOccurrences(of: "health-sync", with: "motion-upload")), let token = HXLive.token else { return }
        let files = ((try? FileManager.default.contentsOfDirectory(at: motionDir, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "hxm" }
        for f in files {
            guard let body = try? Data(contentsOf: f) else { continue }
            let meta = (try? JSONSerialization.jsonObject(with: Data(contentsOf: f.appendingPathExtension("json")))) as? [String: Any] ?? [:]
            var req = URLRequest(url: url)
            req.httpMethod = "POST"
            req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
            req.setValue(token, forHTTPHeaderField: "x-sync-token")
            req.setValue(f.lastPathComponent, forHTTPHeaderField: "x-file")
            if let sid = meta["sid"] as? String { req.setValue(sid, forHTTPHeaderField: "x-session-id") }
            if let st = meta["start_ms"] as? Double { req.setValue(String(Int(st)), forHTTPHeaderField: "x-start-ms") }
            if let n = meta["n"] as? Int { req.setValue(String(n), forHTTPHeaderField: "x-count") }
            req.setValue((meta["zlib"] as? Bool ?? true) ? "zlib" : "none", forHTTPHeaderField: "x-encoding")
            req.httpBody = body
            req.timeoutInterval = 120
            guard let res = try? await URLSession.shared.data(for: req) else { continue }
            let code = (res.1 as? HTTPURLResponse)?.statusCode ?? 0
            // Envoyé, ou refusé pour de bon (séance supprimée, pas d'accord Santé) : on ne garde pas le fichier
            if code == 200 || code == 403 || code == 404 {
                try? FileManager.default.removeItem(at: f); try? FileManager.default.removeItem(at: f.appendingPathExtension("json"))
            }
        }
    }

    // MARK: Séance miroir (montre → iPhone)
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        if toState == .ended || toState == .stopped { mirrored = nil }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) { mirrored = nil }
    func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
        for d in data {
            guard let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let sid = o["sid"] as? String, let view = o["view"] as? [String: Any] else { continue }
            LiveActivityManager.shared.update(sid: sid, name: o["name"] as? String ?? "Séance", view: view, bpm: o["bpm"] as? Int ?? 0, zone: o["zone"] as? Int ?? 0)
        }
    }
}
