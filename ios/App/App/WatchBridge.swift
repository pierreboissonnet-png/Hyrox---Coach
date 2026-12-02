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
        HealthSync.shared.store.workoutSessionMirroringStartHandler = { [weak self] session in
            guard let self else { return }
            session.delegate = self
            self.mirrored = session
        }
        HXLive.onView = { sid, view in LiveActivityManager.shared.update(sid: sid, name: "Séance", view: view, bpm: 0, zone: 0) }
    }

    private var config: [String: Any]? {
        guard let e = HXLive.endpoint, let t = HXLive.token else { return nil }
        return ["endpoint": e.absoluteString, "token": t]
    }
    /// À appeler dès que la synchro Santé est configurée (nouveau jeton)
    func pushConfig() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated, WCSession.default.isPaired, let c = config else { return }
        try? WCSession.default.updateApplicationContext(c)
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
    /// La montre demande la configuration (première ouverture)
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) { replyHandler(config ?? [:]) }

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
