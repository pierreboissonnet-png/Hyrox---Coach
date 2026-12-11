// Détection d'un changement de relais par les mouvements du poignet (option « Relais auto » de la montre).
// Règle volontairement simple pour une première version : les seuils seront ajustés avec les mouvements
// enregistrés pendant vos séances (option « Mouvements »).
import Foundation

struct AutoRelay {
    static let key = "hx.autorelay"
    static var enabled: Bool {
        get { UserDefaults.standard.bool(forKey: key) }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
    // Seuils en g (accélération efficace sur 1 s, gravité retirée)
    static let rest = 0.10      // poignet calme : récupération
    static let work = 0.22      // effort franc
    static let restNeeded = 5   // secondes calmes pendant le relais du partenaire
    static let workNeeded = 4   // secondes d'effort d'affilée pour déclencher
    static let minRelay = 8.0   // pas de relais auto moins de 8 s après le début du relais du partenaire

    private var relay: Double = 0
    private var calm = 0
    private var high: [Double] = []
    private var lastFire: Double = 0

    mutating func reset() { calm = 0; high = [] }

    /// Une mesure par seconde ; renvoie l'heure (s) du début de l'effort quand le relais est détecté
    mutating func feed(relayStart: Double, t: Double, v: Double) -> Double? {
        if relayStart != relay { relay = relayStart; reset() }
        if v < Self.rest { calm += 1; high = []; return nil }
        if v >= Self.work { high.append(t) } else { high = [] }
        guard calm >= Self.restNeeded, high.count >= Self.workNeeded, let start = high.first,
              start - relayStart >= Self.minRelay, t - lastFire > 10 else { return nil }
        lastFire = t; reset()
        return start
    }
}
