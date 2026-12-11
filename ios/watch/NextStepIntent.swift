// Bouton Action de l'Apple Watch Ultra (et Raccourcis, Siri) : « Relais suivant »
// = le bouton principal du chrono (relais, départ, fin d'atelier, étape terminée).
// Réglage sur la montre : Réglages › Bouton Action › Raccourci › « Relais suivant » (Hyrox).
import AppIntents

struct NextStepIntent: AppIntent {
    static let title: LocalizedStringResource = "Relais suivant"
    static let description = IntentDescription("Appuie sur le bouton principal du chrono Hyrox : relais, départ, fin d'atelier ou étape suivante.")
    static let openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        WatchModel.shared?.tapPrimary()
        return .result()
    }
}

struct HyroxShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: NextStepIntent(), phrases: ["Relais suivant dans \(.applicationName)", "Étape suivante dans \(.applicationName)"], shortTitle: "Relais suivant", systemImageName: "arrow.right.circle.fill")
    }
}
