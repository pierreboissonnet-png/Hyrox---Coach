// Bouton Action de l'Apple Watch Ultra.
// Réglage sur la montre : Réglages › Bouton Action › Action : Exercice › App : Hyrox.
//  · 1re pression : démarre la séance Hyrox du jour (celle dont le chrono est ouvert, sinon la plus récente).
//  · Pressions suivantes, pendant la séance : « Relais suivant » = le bouton principal du chrono
//    (relais, départ, fin d'atelier, étape suivante).
// « Relais suivant » existe aussi comme raccourci (Siri, app Raccourcis).
import AppIntents

enum HyroxWorkout: String, AppEnum {
    case hyrox
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Séance"
    static let caseDisplayRepresentations: [HyroxWorkout: DisplayRepresentation] = [.hyrox: DisplayRepresentation(title: "Séance Hyrox", subtitle: "séance du jour")]
}

/// 1re pression du bouton Action : démarre la séance
struct StartHyroxIntent: StartWorkoutIntent {
    static let title: LocalizedStringResource = "Démarrer la séance Hyrox"
    static let suggestedWorkouts: [StartHyroxIntent] = [StartHyroxIntent()]
    @Parameter(title: "Séance") var workoutStyle: HyroxWorkout
    init() { workoutStyle = .hyrox }
    var displayRepresentation: DisplayRepresentation { HyroxWorkout.caseDisplayRepresentations[workoutStyle] ?? DisplayRepresentation(title: "Séance Hyrox") }

    @MainActor
    func perform() async throws -> some IntentResult {
        if let m = WatchModel.shared, !m.active { await m.startFromActionButton() }
        return .result()
    }
}

/// Pendant la séance, le bouton Action fait « Relais suivant » (appelé au démarrage de chaque séance)
func donateNextStepAction() {
    Task { try? await StartHyroxIntent().donate(result: .result(actionButtonIntent: NextStepIntent())) }
}

/// Pressions suivantes : bouton principal du chrono
struct NextStepIntent: AppIntent {
    static let title: LocalizedStringResource = "Relais suivant"
    static let description = IntentDescription("Appuie sur le bouton principal du chrono Hyrox : relais, départ, fin d'atelier ou étape suivante.")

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
