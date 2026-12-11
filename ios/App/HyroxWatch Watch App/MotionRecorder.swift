// Capteurs de mouvement du poignet pendant une séance : 50 mesures par seconde (CoreMotion).
//  · MotionRecorder : enregistre les mouvements pour apprendre à reconnaître les exercices (option « Mouvements »).
//  · MotionHub      : fournit aussi chaque seconde l'intensité du mouvement, pour les relais automatiques (option « Relais auto »).
// Le fichier est compressé à la fin et envoyé à l'iPhone, qui le dépose sur le serveur, privé (comme le cardio).
//
// Format (.hxm, compressé zlib) : UInt32 longueur de l'en-tête JSON, en-tête JSON, puis une trame par mesure :
//   UInt32 ms depuis la 1re mesure, 9 × Int16 (ax, ay, az en mg ; rx, ry, rz en mrad/s ; gx, gy, gz en mg), petit-boutiste.
import Foundation
import CoreMotion

final class MotionHub: @unchecked Sendable {
    private let mm = CMMotionManager()
    private let queue = OperationQueue()
    let recorder = MotionRecorder()
    /// Intensité du mouvement de la dernière seconde : (heure en s depuis 1970, accélération efficace en g)
    var onIntensity: ((Double, Double) -> Void)?
    private var sum = 0.0, n = 0

    /// detect = relais automatiques activés ; l'enregistrement suit l'option « Mouvements »
    func start(sessionId: String, detect: Bool) {
        let rec = MotionRecorder.enabled
        guard rec || detect, mm.isDeviceMotionAvailable, !mm.isDeviceMotionActive else { return }
        if rec { recorder.begin(sessionId: sessionId) }
        sum = 0; n = 0
        queue.maxConcurrentOperationCount = 1
        mm.deviceMotionUpdateInterval = 1.0 / 50
        mm.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: queue) { [weak self] m, _ in
            guard let self, let m else { return }
            self.recorder.ingest(m)
            let a = m.userAcceleration
            self.sum += a.x * a.x + a.y * a.y + a.z * a.z; self.n += 1
            if self.n >= 50 { let rms = (self.sum / Double(self.n)).squareRoot(); self.sum = 0; self.n = 0; self.onIntensity?(Date().timeIntervalSince1970, rms) }
        }
    }
    /// Arrête les capteurs ; renvoie le fichier de mouvements à envoyer (ou nil)
    func stop() -> (URL, [String: Any])? {
        guard mm.isDeviceMotionActive else { return nil }
        mm.stopDeviceMotionUpdates()
        queue.waitUntilAllOperationsAreFinished()
        return recorder.finish()
    }
}

final class MotionRecorder: @unchecked Sendable {
    static let enabledKey = "hx.motion.enabled"
    /// Accord de l'athlète (réglage sur la montre, désactivé par défaut)
    static var enabled: Bool {
        get { UserDefaults.standard.bool(forKey: enabledKey) }
        set { UserDefaults.standard.set(newValue, forKey: enabledKey) }
    }

    private var handle: FileHandle?
    private var url: URL?
    private var buffer = Data()
    private var t0Wall: Double = 0       // heure (ms depuis 1970) de la 1re mesure
    private var t0Dev: TimeInterval = 0  // horodatage capteur de la 1re mesure
    private var sid: String?
    private var count = 0

    func begin(sessionId: String) {
        let u = FileManager.default.temporaryDirectory.appendingPathComponent("motion-\(sessionId)-\(Int(Date().timeIntervalSince1970)).raw")
        FileManager.default.createFile(atPath: u.path, contents: nil)
        guard let h = try? FileHandle(forWritingTo: u) else { return }
        handle = h; url = u; sid = sessionId; count = 0; t0Wall = 0; buffer.removeAll()
    }

    /// Appelé sur la file des capteurs, une fois par mesure
    func ingest(_ m: CMDeviceMotion) {
        guard handle != nil else { return }
        if t0Wall == 0 { t0Wall = (Date().timeIntervalSince1970 * 1000).rounded(); t0Dev = m.timestamp }
        var ms = UInt32(max(0, (m.timestamp - t0Dev) * 1000)).littleEndian
        func q(_ v: Double) -> Int16 { Int16(max(-32767, min(32767, (v * 1000).rounded()))) }
        let vals: [Int16] = [q(m.userAcceleration.x), q(m.userAcceleration.y), q(m.userAcceleration.z),
                             q(m.rotationRate.x), q(m.rotationRate.y), q(m.rotationRate.z),
                             q(m.gravity.x), q(m.gravity.y), q(m.gravity.z)].map { $0.littleEndian }
        withUnsafeBytes(of: &ms) { buffer.append(contentsOf: $0) }
        vals.withUnsafeBytes { buffer.append(contentsOf: $0) }
        count += 1
        if buffer.count >= 22 * 250 { flush() }   // écrit toutes les 5 s
    }
    private func flush() {
        guard !buffer.isEmpty else { return }
        try? handle?.write(contentsOf: buffer)
        buffer.removeAll(keepingCapacity: true)
    }

    /// Termine le fichier (capteurs déjà arrêtés) : (fichier compressé, métadonnées), ou nil si rien d'utile
    func finish() -> (URL, [String: Any])? {
        guard handle != nil else { return nil }
        flush()
        try? handle?.close(); handle = nil
        defer { if let u = url { try? FileManager.default.removeItem(at: u) }; url = nil }
        guard let u = url, let sid, count > 500, let raw = try? Data(contentsOf: u) else { return nil }
        let header: [String: Any] = ["v": 1, "sid": sid, "start_ms": t0Wall, "hz": 50, "n": count,
                                     "frame": "u32 ms, 9 x i16", "fields": ["ax", "ay", "az", "rx", "ry", "rz", "gx", "gy", "gz"],
                                     "units": "mg (a, g), mrad/s (r)", "ref": "xArbitraryZVertical"]
        guard let hdr = try? JSONSerialization.data(withJSONObject: header) else { return nil }
        var out = Data()
        var len = UInt32(hdr.count).littleEndian
        withUnsafeBytes(of: &len) { out.append(contentsOf: $0) }
        out.append(hdr); out.append(raw)
        let z = (try? (out as NSData).compressed(using: .zlib)) as Data?
        // Dossier gardé jusqu'à la fin du transfert vers l'iPhone (supprimé ensuite par WatchModel)
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("motion", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dest = dir.appendingPathComponent("motion-\(sid)-\(Int(t0Wall)).hxm")
        do { try (z ?? out).write(to: dest) } catch { return nil }
        return (dest, ["sid": sid, "start_ms": t0Wall, "n": count, "zlib": z != nil])
    }
}
