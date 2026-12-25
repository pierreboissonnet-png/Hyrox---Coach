// Réveil en sommeil léger (version 2.2) : l'iPhone envoie les prochaines sonneries ; la montre ouvre une
// « session réveil intelligent » (WKExtendedRuntimeSession) au début de la fenêtre (30 min avant l'heure par défaut),
// surveille les mouvements du poignet et vibre dès que le sommeil paraît léger, au plus tard à l'heure prévue.
// Le réveil de l'iPhone (clairon et phrase) reste la sécurité à l'heure exacte.
import Foundation
import WatchKit
import CoreMotion
import AVFoundation

final class SmartAlarm: NSObject, WKExtendedRuntimeSessionDelegate {
    static let shared = SmartAlarm()
    static let key = "hx.alarms"
    private var session: WKExtendedRuntimeSession?
    private var current: [String: Any]?
    private let motion = CMMotionManager()
    private var timer: Timer?
    private var moves: [Date] = []
    private var fired = false
    private let voice = AVSpeechSynthesizer()
    /// Appelé quand la montre réveille (titre, phrase) ; nil à l'arrêt
    var onRing: ((String, String)?) -> Void = { _ in }

    private func ms(_ a: [String: Any]) -> Double { (a["at"] as? NSNumber)?.doubleValue ?? (a["at"] as? Double) ?? 0 }

    private var stored: [[String: Any]] { (UserDefaults.standard.array(forKey: SmartAlarm.key) ?? []).compactMap { $0 as? [String: Any] } }
    /// Sonnerie toujours voulue par l'utilisateur (réveil activé, jour coché, sommeil léger) dont la fenêtre contient `date`
    /// (version 2.3.1 : une session programmée avant la désactivation du réveil ne doit plus sonner)
    private func valid(at date: Date = Date()) -> [String: Any]? {
        let now = date.timeIntervalSince1970 * 1000
        return stored.filter { a in
            guard a["smart"] as? Bool ?? false else { return false }
            let w = Double((a["window"] as? NSNumber)?.intValue ?? 30) * 60000
            return now >= ms(a) - w - 120000 && now <= ms(a) + 600000
        }.sorted { ms($0) < ms($1) }.first
    }
    /// Toujours valable : même identifiant encore dans la liste, à la même heure
    private func stillWanted(_ c: [String: Any]) -> Bool {
        if c["snooze"] as? Bool ?? false { return true }
        guard let id = c["id"] as? String else { return false }
        return stored.contains { ($0["id"] as? String) == id && ($0["smart"] as? Bool ?? false) && abs(ms($0) - ms(c)) < 60000 }
    }

    /// Session relancée par watchOS (l'app avait été fermée) : on la reprend si la sonnerie est toujours voulue, sinon on l'annule
    func adopt(_ s: WKExtendedRuntimeSession) {
        guard let c = valid() else { s.invalidate(); return }
        if let old = session, old !== s, old.state != .running { old.invalidate() }
        s.delegate = self
        current = c
        session = s
    }

    /// Liste reçue de l'iPhone : rangée puis prochaine session programmée ([] : réveil désactivé, tout est annulé)
    func store(_ list: [Any]) {
        UserDefaults.standard.set(list, forKey: SmartAlarm.key)
        DispatchQueue.main.async { self.scheduleNext(force: true) }
    }

    /// Prochaine sonnerie « sommeil léger » dont la fenêtre n'a pas commencé
    private var next: [String: Any]? {
        let now = Date().timeIntervalSince1970 * 1000
        return ((UserDefaults.standard.array(forKey: SmartAlarm.key) ?? []).compactMap { $0 as? [String: Any] })
            .filter { ($0["smart"] as? Bool ?? false) && ms($0) - Double(($0["window"] as? NSNumber)?.intValue ?? 30) * 60000 > now + 60000 }
            .sorted { ms($0) < ms($1) }.first
    }

    func scheduleNext(force: Bool = false) {
        if let s = session, s.state == .running {
            if let c = current, !stillWanted(c), !fired { stop() }   // réveil désactivé pendant la fenêtre : on arrête
            return
        }
        if !force, let s = session, s.state == .scheduled { return }
        session?.invalidate(); session = nil
        guard let n = next else { return }
        let at = Date(timeIntervalSince1970: ms(n) / 1000), w = Double((n["window"] as? NSNumber)?.intValue ?? 30)
        let s = WKExtendedRuntimeSession()
        s.delegate = self
        current = n
        session = s
        s.start(at: at.addingTimeInterval(-w * 60))
    }

    // MARK: Session
    func extendedRuntimeSessionDidStart(_ s: WKExtendedRuntimeSession) {
        fired = false; moves = []
        if current == nil { current = valid() }
        guard let c = current, stillWanted(c) else { current = nil; s.invalidate(); return }   // plus voulue : pas de réveil
        if motion.isAccelerometerAvailable {
            motion.accelerometerUpdateInterval = 0.2
            motion.startAccelerometerUpdates(to: .main) { [weak self] d, _ in
                guard let self, let a = d?.acceleration else { return }
                let g = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
                if abs(g - 1) > 0.08 { self.moves.append(Date()) }
            }
        }
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.check() }
    }

    /// Mouvements répétés (sommeil léger) après 2 min de fenêtre, ou heure prévue atteinte → réveil
    private func check() {
        guard !fired, let c = current else { return }
        let deadline = Date(timeIntervalSince1970: ms(c) / 1000)
        moves = moves.filter { $0 > Date().addingTimeInterval(-60) }
        let w = Double((c["window"] as? NSNumber)?.intValue ?? 30) * 60
        let started = deadline.addingTimeInterval(-w)
        if Date() >= deadline || (Date().timeIntervalSince(started) > 120 && moves.count >= 6) { ring() }
    }

    private func ring() {
        guard let s = session, let c = current else { return }
        guard stillWanted(c) else { stop(); return }
        fired = true
        motion.stopAccelerometerUpdates()
        s.notifyUser(hapticType: .notification) { _ in 2.0 }
        let title = c["title"] as? String ?? "Réveil", phrase = c["phrase"] as? String ?? ""
        onRing((title, phrase))
        if !phrase.isEmpty {
            let u = AVSpeechUtterance(string: phrase)
            u.voice = AVSpeechSynthesisVoice(language: "fr-FR")
            voice.speak(u)
        }
    }

    /// « Debout » : fin du réveil
    func stop() {
        timer?.invalidate(); timer = nil
        motion.stopAccelerometerUpdates()
        session?.invalidate()
        onRing(nil)
    }

    /// « 5 min » : la vibration s'arrête et reprend 5 minutes plus tard (une fois)
    func snooze() {
        guard let s = session, s.state == .running else { stop(); return }
        s.invalidate()
        onRing(nil)
        let again = WKExtendedRuntimeSession()
        again.delegate = self
        if var c = current { c["at"] = (Date().timeIntervalSince1970 + 300) * 1000; c["window"] = 0; c["snooze"] = true; current = c }
        session = again
        again.start(at: Date().addingTimeInterval(295))
    }

    func extendedRuntimeSessionWillExpire(_ s: WKExtendedRuntimeSession) { if !fired, let c = current, stillWanted(c) { ring() } else if !fired { s.invalidate() } }

    func extendedRuntimeSession(_ s: WKExtendedRuntimeSession, didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        guard s === session else { return }
        timer?.invalidate(); timer = nil
        motion.stopAccelerometerUpdates()
        session = nil
        DispatchQueue.main.async { self.scheduleNext() }
    }
}
