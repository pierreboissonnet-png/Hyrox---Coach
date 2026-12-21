// Données affichées par les widgets iPhone et les complications Apple Watch : prochaine course et séances
// des jours à venir. L'app web les envoie à chaque ouverture (HXLive.glance) ; l'iPhone les range dans
// l'App Group partagé avec son widget et les transmet à la montre, qui fait de même pour ses complications.
// ⚠️ Fichier identique dans HyroxWidget/ et « HyroxWatch Watch App/ » (vérifié par npm test).
import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

struct HXGlance: Codable, Equatable {
    struct Race: Codable, Equatable {
        var name: String
        var date: String          // AAAA-MM-JJ
        var type: String = ""     // « Hyrox Doubles », « Spartan HH12 »…
        var goal: String = ""     // objectif affiché (« 1:15:00 »)
        init(name: String, date: String, type: String = "", goal: String = "") { self.name = name; self.date = date; self.type = type; self.goal = goal }
        init(from dec: Decoder) throws {
            let c = try dec.container(keyedBy: CodingKeys.self)
            name = try c.decode(String.self, forKey: .name); date = try c.decode(String.self, forKey: .date)
            type = try c.decodeIfPresent(String.self, forKey: .type) ?? ""; goal = try c.decodeIfPresent(String.self, forKey: .goal) ?? ""
        }
    }
    struct Day: Codable, Equatable {
        var date: String          // AAAA-MM-JJ
        var title: String
        var detail: String = ""
        var rest: Bool = false
        var done: Bool = false
        init(date: String, title: String, detail: String = "", rest: Bool = false, done: Bool = false) { self.date = date; self.title = title; self.detail = detail; self.rest = rest; self.done = done }
        init(from dec: Decoder) throws {
            let c = try dec.container(keyedBy: CodingKeys.self)
            date = try c.decode(String.self, forKey: .date); title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
            detail = try c.decodeIfPresent(String.self, forKey: .detail) ?? ""
            rest = try c.decodeIfPresent(Bool.self, forKey: .rest) ?? false; done = try c.decodeIfPresent(Bool.self, forKey: .done) ?? false
        }
    }
    var race: Race?
    var days: [Day] = []
    var updated: Double = 0
    init(race: Race?, days: [Day], updated: Double = 0) { self.race = race; self.days = days; self.updated = updated }
    init(from dec: Decoder) throws {
        let c = try dec.container(keyedBy: CodingKeys.self)
        race = try c.decodeIfPresent(Race.self, forKey: .race)
        days = try c.decodeIfPresent([Day].self, forKey: .days) ?? []
        updated = try c.decodeIfPresent(Double.self, forKey: .updated) ?? 0
    }

    static let group = "group.fr.boissonnet.hyroxcoach"
    static let key = "hx.glance"
    static var defaults: UserDefaults { UserDefaults(suiteName: group) ?? .standard }

    static func load() -> HXGlance? {
        guard let d = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(HXGlance.self, from: d)
    }
    /// Range les données reçues (JSON) et rafraîchit les widgets ; renvoie false si rien n'a changé
    @discardableResult static func store(_ data: Data) -> Bool {
        guard let g = try? JSONDecoder().decode(HXGlance.self, from: data) else { return false }
        if let old = load(), old.race == g.race, old.days == g.days { return false }
        defaults.set(data, forKey: key)
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
        return true
    }

    // MARK: Dates (calendrier local)
    private static let fmt: DateFormatter = {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current; f.dateFormat = "yyyy-MM-dd"; return f
    }()
    static func iso(_ d: Date) -> String { fmt.string(from: d) }
    static func date(_ s: String) -> Date? { fmt.date(from: s) }

    /// Jours restants avant la course (0 = jour J), nil si pas de course ou course passée
    func daysToRace(at now: Date) -> Int? {
        guard let r = race, let d = HXGlance.date(r.date) else { return nil }
        let cal = Calendar.current
        let n = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: d)).day ?? 0
        return n >= 0 ? n : nil
    }
    /// Séances prévues ce jour-là (repos inclus)
    func sessions(at now: Date) -> [Day] { let k = HXGlance.iso(now); return days.filter { $0.date == k } }

    static let sample = HXGlance(
        race: Race(name: "Hyrox Toulouse", date: iso(Date().addingTimeInterval(42 * 86400)), type: "Hyrox Doubles", goal: "1:15:00"),
        days: [Day(date: iso(Date()), title: "Seuil course", detail: "50 min")], updated: 0)
}

/// « J-42 », « Jour J »
func hxCountdown(_ n: Int) -> String { n == 0 ? "Jour J" : "J-\(n)" }
