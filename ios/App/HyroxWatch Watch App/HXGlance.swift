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
    var rhr: Int? = nil           // FC au repos du jour (Santé)
    var rhrAvg: Int? = nil        // moyenne des 4 dernières semaines
    var forme: String = ""        // « Bonne », « Moyenne », « Fatigue » (ressenti du jour)
    var updated: Double = 0
    init(race: Race?, days: [Day], rhr: Int? = nil, rhrAvg: Int? = nil, forme: String = "", updated: Double = 0) {
        self.race = race; self.days = days; self.rhr = rhr; self.rhrAvg = rhrAvg; self.forme = forme; self.updated = updated
    }
    init(from dec: Decoder) throws {
        let c = try dec.container(keyedBy: CodingKeys.self)
        race = try c.decodeIfPresent(Race.self, forKey: .race)
        days = try c.decodeIfPresent([Day].self, forKey: .days) ?? []
        rhr = try c.decodeIfPresent(Int.self, forKey: .rhr); rhrAvg = try c.decodeIfPresent(Int.self, forKey: .rhrAvg)
        forme = try c.decodeIfPresent(String.self, forKey: .forme) ?? ""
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
        if var old = load() { old.updated = g.updated; if old == g { return false } }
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
    /// Les 7 jours (lundi → dimanche) de la semaine de `now`
    static func week(of now: Date) -> [Date] {
        var cal = Calendar(identifier: .gregorian); cal.firstWeekday = 2
        let start = cal.dateInterval(of: .weekOfYear, for: now)?.start ?? cal.startOfDay(for: now)
        return (0..<7).compactMap { cal.date(byAdding: .day, value: $0, to: start) }
    }
    /// Semaine du plan : séances prévues (hors repos) et validées
    func weekProgress(at now: Date) -> (done: Int, planned: Int) {
        let keys = Set(HXGlance.week(of: now).map(HXGlance.iso))
        let w = days.filter { keys.contains($0.date) && !$0.rest }
        return (w.filter { $0.done }.count, w.count)
    }

    static let sample = HXGlance(
        race: Race(name: "Hyrox Toulouse", date: iso(Date().addingTimeInterval(42 * 86400)), type: "Hyrox Doubles", goal: "1:15:00"),
        days: week(of: Date()).enumerated().map { i, d in
            Day(date: iso(d), title: ["Seuil course", "Repos", "Renfo Hyrox", "Footing", "Simulation", "Sortie longue", "Repos"][i], detail: i % 3 == 1 ? "" : "50 min", rest: i == 1 || i == 6, done: i < 2) },
        rhr: 52, rhrAvg: 54, forme: "Bonne", updated: 0)
}

/// « J-42 », « Jour J »
func hxCountdown(_ n: Int) -> String { n == 0 ? "Jour J" : "J-\(n)" }
