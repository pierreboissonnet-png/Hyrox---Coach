// Séance d'entraînement sur la montre : capteur cardiaque, enregistrement dans Santé / Activité,
// et séance « miroir » vers l'iPhone (watchOS 10) pour la Live Activity.
// Type d'activité : Renforcement fonctionnel (comptabilisé dans les anneaux Activité).
import Foundation
import Combine
import HealthKit

final class WorkoutManager: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    static let activity: HKWorkoutActivityType = .functionalStrengthTraining

    let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    @Published var running = false
    @Published var kcal: Double = 0
    private(set) var startDate: Date?
    /// FC reçue du capteur (valeur, date de mesure)
    var onHR: ((Double, Date) -> Void)?
    /// Séance arrêtée par watchOS (autre app d'exercice lancée, accès refusé…) : message affiché sur la montre
    var onError: ((String) -> Void)?
    /// Accès Santé refusé à Hyrox (enregistrement des séances ou de la FC) : sans lui, pas de cardio
    var healthDenied: Bool {
        store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingDenied || store.authorizationStatus(for: HKQuantityType(.heartRate)) == .sharingDenied
    }
    private let bpmUnit = HKUnit.count().unitDivided(by: .minute())

    func requestAuthorization() async {
        let read: Set<HKObjectType> = [HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned), HKObjectType.workoutType()]
        let share: Set<HKSampleType> = [HKObjectType.workoutType(), HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        try? await store.requestAuthorization(toShare: share, read: read)
    }

    func start() async throws {
        if running { return }
        let c = HKWorkoutConfiguration()
        c.activityType = Self.activity
        c.locationType = .indoor
        let s = try HKWorkoutSession(healthStore: store, configuration: c)
        let b = s.associatedWorkoutBuilder()
        b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: c)
        s.delegate = self
        b.delegate = self
        session = s; builder = b
        let d = Date()
        startDate = d
        s.startActivity(with: d)
        try await b.beginCollection(at: d)
        // iPhone réveillé en arrière-plan : Live Activity mise à jour par la montre
        try? await s.startMirroringToCompanionDevice()
        await MainActor.run { running = true }
    }

    /// Envoie un petit message à l'iPhone (écran + FC) par la séance miroir
    func sendToPhone(_ obj: [String: Any]) {
        guard let s = session, let data = try? JSONSerialization.data(withJSONObject: obj) else { return }
        Task { try? await s.sendToRemoteWorkoutSession(data: data) }
    }

    /// Termine et enregistre la séance dans Santé ; renvoie toutes les mesures de FC (seconde par seconde)
    func end() async -> [(Date, Double)] {
        guard let s = session, let b = builder, let start = startDate else { return [] }
        let stop = Date()
        s.stopActivity(with: stop)
        s.end()
        try? await b.endCollection(at: stop)
        _ = try? await b.finishWorkout()
        session = nil; builder = nil
        await MainActor.run { running = false }
        return await allHeartRates(from: start, to: stop)
    }

    /// Toutes les valeurs de FC enregistrées pendant la séance (les séries HealthKit contiennent une mesure par seconde)
    func allHeartRates(from a: Date, to b: Date) async -> [(Date, Double)] {
        await withCheckedContinuation { cont in
            var out: [(Date, Double)] = []
            let pred = HKQuery.predicateForSamples(withStart: a, end: b, options: [])
            let q = HKQuantitySeriesSampleQuery(quantityType: HKQuantityType(.heartRate), predicate: pred) { _, quantity, interval, _, done, _ in
                if let quantity, let interval { out.append((interval.start, quantity.doubleValue(for: self.bpmUnit))) }
                if done { cont.resume(returning: out.sorted { $0.0 < $1.0 }) }
            }
            store.execute(q)
        }
    }

    // MARK: HKWorkoutSessionDelegate
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {}
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        onError?("Séance arrêtée par la montre : " + error.localizedDescription + " (une autre app d'exercice est-elle lancée ?)")
    }

    // MARK: HKLiveWorkoutBuilderDelegate
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        if collectedTypes.contains(HKQuantityType(.heartRate)), let st = workoutBuilder.statistics(for: HKQuantityType(.heartRate)), let q = st.mostRecentQuantity() {
            let date = st.mostRecentQuantityDateInterval()?.start ?? Date()
            onHR?(q.doubleValue(for: bpmUnit), date)
        }
        if collectedTypes.contains(HKQuantityType(.activeEnergyBurned)), let e = workoutBuilder.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity() {
            let v = e.doubleValue(for: .kilocalorie())
            DispatchQueue.main.async { self.kcal = v }
        }
    }
}
