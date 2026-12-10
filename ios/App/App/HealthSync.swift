// Synchronisation automatique de l'app Santé vers Hyrox Coach.
// Lit HealthKit (FC, sommeil, FC au repos, VFC, VO2max, poids, pas, énergie, respiration, règles, entraînements)
// et l'envoie à la fonction « health-sync » du serveur, au même format que l'application Health Auto Export :
// toute la logique de rangement (nuits, séances, cardio des séances) reste côté serveur, inchangée.
// Fonctionne au premier plan (ouverture de l'app) et en arrière-plan (« background delivery » de HealthKit).
import Foundation
import HealthKit

final class HealthSync {
    static let shared = HealthSync()
    let store = HKHealthStore()
    private let defaults = UserDefaults.standard
    private let kEndpoint = "hx.health.endpoint", kToken = "hx.health.token", kLast = "hx.health.lastSync"
    private var current: Task<[String: Any], Error>?
    private let lock = NSLock()

    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }
    var isConfigured: Bool { defaults.string(forKey: kEndpoint) != nil && defaults.string(forKey: kToken) != nil }
    var lastSync: Date? { defaults.object(forKey: kLast) as? Date }

    func configure(endpoint: String, token: String) {
        defaults.set(endpoint, forKey: kEndpoint)
        defaults.set(token, forKey: kToken)
    }

    // MARK: Types lus
    private var quantityTypes: [(HKQuantityTypeIdentifier, String, HKUnit)] {
        [(.heartRate, "heart_rate", HKUnit.count().unitDivided(by: .minute())),
         (.restingHeartRate, "resting_heart_rate", HKUnit.count().unitDivided(by: .minute())),
         (.heartRateVariabilitySDNN, "heart_rate_variability", .secondUnit(with: .milli)),
         (.vo2Max, "vo2_max", HKUnit(from: "ml/kg*min")),
         (.bodyMass, "weight_body_mass", .gramUnit(with: .kilo)),
         (.bodyFatPercentage, "body_fat_percentage", .percent()),
         (.respiratoryRate, "respiratory_rate", HKUnit.count().unitDivided(by: .minute()))]
    }
    private var dailySums: [(HKQuantityTypeIdentifier, String, HKUnit)] {
        [(.stepCount, "step_count", .count()), (.activeEnergyBurned, "active_energy", .kilocalorie())]
    }
    var readTypes: Set<HKObjectType> {
        var s = Set<HKObjectType>()
        quantityTypes.forEach { s.insert(HKQuantityType($0.0)) }
        dailySums.forEach { s.insert(HKQuantityType($0.0)) }
        s.insert(HKCategoryType(.sleepAnalysis))
        s.insert(HKCategoryType(.menstrualFlow))
        s.insert(HKObjectType.workoutType())
        return s
    }

    func requestAuthorization() async throws {
        try await store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: readTypes)
    }

    /// Réveil en arrière-plan quand de nouvelles données arrivent (au plus une fois par heure)
    func enableBackgroundDelivery() {
        guard isAvailable else { return }
        let watched: [HKSampleType] = [HKQuantityType(.heartRate), HKCategoryType(.sleepAnalysis), HKQuantityType(.restingHeartRate), HKObjectType.workoutType(), HKQuantityType(.bodyMass)]
        for t in watched {
            let q = HKObserverQuery(sampleType: t, predicate: nil) { [weak self] _, done, error in
                guard error == nil, let self else { done(); return }
                Task { _ = try? await self.sync(); done() }
            }
            store.execute(q)
            store.enableBackgroundDelivery(for: t, frequency: .hourly) { _, _ in }
        }
    }

    // MARK: Synchronisation
    /// Lit tout ce qui est arrivé depuis la dernière synchro (14 jours la première fois) et l'envoie au serveur
    /// Une synchro déjà en cours (ouverture de l'app, arrière-plan) : on attend son résultat au lieu de répondre « déjà en cours »,
    /// pour que l'app web sache quand recharger les données
    @discardableResult
    func sync() async throws -> [String: Any] {
        lock.lock()
        if let t = current { lock.unlock(); return try await t.value }
        let t = Task { try await self.runSync() }
        current = t; lock.unlock()
        defer { lock.lock(); current = nil; lock.unlock() }
        return try await t.value
    }
    private func runSync() async throws -> [String: Any] {
        guard isAvailable, let endpoint = defaults.string(forKey: kEndpoint), let token = defaults.string(forKey: kToken), let url = URL(string: endpoint) else { return ["skipped": "non configuré"] }
        let now = Date()
        // Un peu de recouvrement : le serveur fusionne les doublons
        let since = (lastSync ?? now.addingTimeInterval(-14 * 86400)).addingTimeInterval(-3 * 3600)
        var metrics: [[String: Any]] = []
        var anchors: [String: HKQueryAnchor] = [:]
        // Échantillons AJOUTÉS à Santé depuis la dernière synchro (et non datés depuis) : la FC au repos, par exemple,
        // est calculée par la montre en fin de journée mais datée du matin ; filtrée par date, elle était manquée.
        func fresh(_ type: HKSampleType, since: Date) async throws -> [HKSample] {
            let (L, a) = try await added(type, fallbackSince: since)
            if let a { anchors[type.identifier] = a }
            return L
        }
        for (id, name, unit) in quantityTypes {
            let pts = try await fresh(HKQuantityType(id), since: since).compactMap { s -> [String: Any]? in
                guard let q = s as? HKQuantitySample else { return nil }
                return ["date": iso(q.startDate), "qty": q.quantity.doubleValue(for: unit)]
            }
            if !pts.isEmpty { metrics.append(["name": name, "units": unit.unitString, "data": pts]) }
        }
        for (id, name, unit) in dailySums {
            let pts = try await daily(HKQuantityType(id), unit: unit, since: since, to: now)
            if !pts.isEmpty { metrics.append(["name": name, "units": unit.unitString, "data": pts]) }
        }
        let sleep = try await fresh(HKCategoryType(.sleepAnalysis), since: since.addingTimeInterval(-12 * 3600)).compactMap { s -> [String: Any]? in
            guard let c = s as? HKCategorySample else { return nil }
            return ["startDate": iso(c.startDate), "endDate": iso(c.endDate), "value": String(c.value)]
        }
        if !sleep.isEmpty { metrics.append(["name": "sleep_analysis", "data": sleep]) }
        let flow = try await fresh(HKCategoryType(.menstrualFlow), since: since).compactMap { s -> [String: Any]? in
            guard let c = s as? HKCategorySample, c.value != 5 else { return nil }   // 5 = « aucun » saignement
            return ["date": iso(c.startDate), "value": String(c.value)]
        }
        if !flow.isEmpty { metrics.append(["name": "menstrual_flow", "data": flow]) }
        var workouts: [[String: Any]] = []
        let ws = try await fresh(HKObjectType.workoutType(), since: since)
        for s in ws {
            guard let w = s as? HKWorkout else { continue }
            var o: [String: Any] = ["name": activityName(w.workoutActivityType), "start": iso(w.startDate), "end": iso(w.endDate)]
            if let d = w.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity() ?? w.totalDistance { o["distance"] = ["qty": d.doubleValue(for: .meterUnit(with: .kilo)), "units": "km"] as [String: Any] }
            if let e = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity() { o["activeEnergyBurned"] = ["qty": e.doubleValue(for: .kilocalorie()), "units": "kcal"] as [String: Any] }
            if let h = w.statistics(for: HKQuantityType(.heartRate))?.averageQuantity() { o["avgHeartRate"] = ["qty": h.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))] as [String: Any] }
            workouts.append(o)
        }
        let body: [String: Any] = ["timezone": TimeZone.current.identifier, "source": "App iPhone", "data": ["metrics": metrics, "workouts": workouts]]
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "x-sync-token")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        req.timeoutInterval = 60
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let out = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        if code == 200 {
            defaults.set(now, forKey: kLast)
            for (k, a) in anchors { if let d = try? NSKeyedArchiver.archivedData(withRootObject: a, requiringSecureCoding: true) { defaults.set(d, forKey: "hx.anchor." + k) } }
        }
        return ["status": code, "result": out, "points": metrics.reduce(0) { $0 + (($1["data"] as? [Any])?.count ?? 0) }, "workouts": workouts.count]
    }

    // MARK: Requêtes HealthKit
    /// Échantillons ajoutés depuis l'ancre enregistrée ; sans ancre (première fois), ceux datés depuis fallbackSince
    private func added(_ type: HKSampleType, fallbackSince: Date) async throws -> ([HKSample], HKQueryAnchor?) {
        var anchor: HKQueryAnchor?
        if let d = defaults.data(forKey: "hx.anchor." + type.identifier) { anchor = try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: d) }
        let pred = anchor == nil ? HKQuery.predicateForSamples(withStart: fallbackSince.addingTimeInterval(-3 * 86400), end: nil, options: .strictStartDate) : nil   // 3 jours de plus : rattrape ce qui a été manqué
        return try await withCheckedThrowingContinuation { cont in
            let q = HKAnchoredObjectQuery(type: type, predicate: pred, anchor: anchor, limit: HKObjectQueryNoLimit) { _, res, _, newAnchor, err in
                if let err { cont.resume(throwing: err) } else { cont.resume(returning: ((res ?? []).sorted { $0.startDate < $1.startDate }, newAnchor)) }
            }
            store.execute(q)
        }
    }
    private func samples(_ type: HKSampleType, since: Date) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { cont in
            let pred = HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)
            let q = HKSampleQuery(sampleType: type, predicate: pred, limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, res, err in
                if let err { cont.resume(throwing: err) } else { cont.resume(returning: res ?? []) }
            }
            store.execute(q)
        }
    }
    /// Totaux par jour (pas, énergie active) : un point à midi par jour
    private func daily(_ type: HKQuantityType, unit: HKUnit, since: Date, to: Date) async throws -> [[String: Any]] {
        let cal = Calendar.current, start = cal.startOfDay(for: since)
        return try await withCheckedThrowingContinuation { cont in
            let q = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: to), options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
            q.initialResultsHandler = { _, res, err in
                if let err { cont.resume(throwing: err); return }
                var out: [[String: Any]] = []
                res?.enumerateStatistics(from: start, to: to) { st, _ in
                    if let v = st.sumQuantity()?.doubleValue(for: unit), v > 0 { out.append(["date": self.iso(st.startDate.addingTimeInterval(12 * 3600)), "qty": v]) }
                }
                cont.resume(returning: out)
            }
            store.execute(q)
        }
    }
    private func iso(_ d: Date) -> String { let f = ISO8601DateFormatter(); f.timeZone = .current; return f.string(from: d) }
    private func activityName(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .running: return "Course"
        case .cycling: return "Vélo"
        case .rowing: return "Rameur"
        case .swimming: return "Natation"
        case .walking: return "Marche"
        case .hiking: return "Randonnée"
        case .elliptical: return "Elliptique"
        case .stairClimbing, .stairs: return "Escaliers"
        case .yoga, .pilates: return "Yoga"
        case .functionalStrengthTraining, .traditionalStrengthTraining, .crossTraining, .highIntensityIntervalTraining, .coreTraining, .mixedCardio: return "Renforcement / training"
        case .tennis, .squash, .badminton, .racquetball, .tableTennis: return "Raquette"
        case .soccer, .basketball, .handball, .rugby, .volleyball: return "Sport collectif"
        case .climbing: return "Escalade"
        case .boxing, .kickboxing, .martialArts: return "Sport de combat"
        case .downhillSkiing, .crossCountrySkiing, .snowboarding: return "Ski"
        default: return "Entraînement"
        }
    }
}
