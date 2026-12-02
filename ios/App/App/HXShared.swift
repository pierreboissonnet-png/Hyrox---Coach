// Partagé entre l'app iPhone et l'extension « HyroxWidget » (Live Activity).
// ⚠️ Dans Xcode, ce fichier doit appartenir aux DEUX cibles : App et HyroxWidgetExtension
// (panneau de droite › Target Membership).
import Foundation
import ActivityKit
import AppIntents

/// Live Activity d'une séance : écran verrouillé et Dynamic Island
struct HXLiveAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var title: String = ""
        var sub: String = ""
        var t0: Double = 0        // départ de la séance (secondes depuis 1970)
        var seg0: Double = 0      // début du segment / de l'étape en cours
        var segT: Double = 0      // objectif du segment (s)
        var relW: String = ""     // athlète du relais en cours
        var relS: Double = 0      // début du relais en cours
        var relT: Double = 0      // objectif du relais (s)
        var next: String = ""
        var bpm: Int = 0
        var zone: Int = 0
        var done: Bool = false
        var end: Double = 0
        var btnId: String = ""    // « k|id » envoyé tel quel au serveur
        var btnLabel: String = ""
        var btnTone: String = ""
    }
    var sid: String
    var name: String
}

enum HXLive {
    private static func num(_ v: Any?) -> Double { if let n = v as? NSNumber { return n.doubleValue }; if let d = v as? Double { return d }; if let i = v as? Int { return Double(i) }; return 0 }

    /// Écran montre (JSON publié par le chrono) → état de la Live Activity
    static func state(view: [String: Any], bpm: Int, zone: Int) -> HXLiveAttributes.ContentState {
        var s = HXLiveAttributes.ContentState()
        s.title = view["title"] as? String ?? ""
        s.sub = view["sub"] as? String ?? ""
        s.t0 = num(view["t0"]) / 1000
        s.seg0 = num(view["seg0"]) / 1000
        s.segT = num(view["segT"])
        s.next = view["next"] as? String ?? ""
        s.done = view["done"] as? Bool ?? false
        s.end = num(view["end"]) / 1000
        if let rel = view["rel"] as? [String: Any] {
            let w = rel["w"] as? String ?? ""
            s.relW = (view["names"] as? [String: Any])?[w] as? String ?? w
            s.relS = num(rel["s"]) / 1000
            s.relT = num(rel["T"])
        }
        if let b = (view["btn"] as? [[String: Any]])?.first, let id = b["id"] as? String, let k = view["k"] as? String {
            s.btnId = k + "|" + id; s.btnLabel = b["label"] as? String ?? ""; s.btnTone = b["tone"] as? String ?? ""
        }
        s.bpm = bpm; s.zone = zone
        return s
    }

    /// Adresse de la fonction « watch-live » (même serveur que la synchro Santé) et jeton personnel
    static var endpoint: URL? {
        guard let e = UserDefaults.standard.string(forKey: "hx.health.endpoint") else { return nil }
        return URL(string: e.replacingOccurrences(of: "health-sync", with: "watch-live"))
    }
    static var token: String? { UserDefaults.standard.string(forKey: "hx.health.token") }

    /// Appel à watch-live (op « tick », « sessions », « end »)
    static func call(_ body: [String: Any]) async throws -> [String: Any] {
        guard let url = endpoint, let token else { throw NSError(domain: "HXLive", code: 1, userInfo: [NSLocalizedDescriptionKey: "Synchro Santé non configurée"]) }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-sync-token")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        req.timeoutInterval = 15
        let (data, _) = try await URLSession.shared.data(for: req)
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    /// Appelé par l'app quand une nouvelle vue arrive après un tap (mise à jour de la Live Activity)
    static var onView: ((String, [String: Any]) -> Void)?
}

/// Bouton de la Live Activity / Dynamic Island : envoie le tap comme s'il venait de la montre
struct HXTapIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pointer le relais"
    static let isDiscoverable: Bool = false
    @Parameter(title: "Séance") var sid: String
    @Parameter(title: "Action") var action: String
    init() {}
    init(sid: String, action: String) { self.sid = sid; self.action = action }

    func perform() async throws -> some IntentResult {
        let at = Date().timeIntervalSince1970 * 1000
        let r = try await HXLive.call(["op": "tick", "session_id": sid, "taps": [["a": action, "at": at]]])
        // Le téléphone qui pointe applique le tap en moins d'une seconde : on relit l'écran juste après
        try? await Task.sleep(nanoseconds: 1_200_000_000)
        let r2 = (try? await HXLive.call(["op": "tick", "session_id": sid])) ?? r
        if let v = r2["view"] as? [String: Any] { HXLive.onView?(sid, v) }
        return .result()
    }
}
