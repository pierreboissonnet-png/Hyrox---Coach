// Réveil personnalisé (version 2.2) : AlarmKit (iOS 26) sonne même en silencieux ou en Concentration.
// La veille, l'app prépare le son de chaque sonnerie : clairon (ou son doux) puis la phrase du coach dite par
// une voix française d'iOS, enregistré dans Library/Sounds. Les sonneries sont aussi envoyées à la montre
// (réveil en sommeil léger, voir SmartAlarm.swift côté montre).
// Côté web : window.Capacitor.Plugins.HXAlarm.status() / authorize() / schedule({ alarms }) / preview({ phrase, sound, voice })
import Foundation
import Capacitor
import AVFoundation
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
#endif

@objc(HXAlarmPlugin)
public class HXAlarmPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {
    public let identifier = "HXAlarmPlugin"
    public let jsName = "HXAlarm"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "preview", returnType: CAPPluginReturnPromise),
    ]
    private var player: AVAudioPlayer?
    private let speaker = AVSpeechSynthesizer()
    private var pending: AVSpeechUtterance?

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            let st = AlarmManager.shared.authorizationState
            let n = (try? AlarmManager.shared.alarms.count) ?? 0
            call.resolve(["available": true, "authorized": st == .authorized, "asked": st != .notDetermined, "os": UIDevice.current.systemVersion, "scheduled": n])
            return
        }
        #endif
        call.resolve(["available": false, "reason": "iOS 26 requis", "os": UIDevice.current.systemVersion])
    }

    @objc func authorize(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            Task {
                do { let st = try await AlarmManager.shared.requestAuthorization(); call.resolve(["authorized": st == .authorized]) }
                catch { call.reject(error.localizedDescription) }
            }
            return
        }
        #endif
        call.resolve(["authorized": false])
    }

    /// Remplace toutes les sonneries programmées par la liste reçue ([] : tout annuler)
    @objc func schedule(_ call: CAPPluginCall) {
        let items = ((call.options["alarms"] as? [Any]) ?? []).compactMap { ($0 as? [String: Any]).flatMap(HXAlarmItem.init(dict:)) }
        WatchBridge.shared.sendAlarms(items.map { $0.watchDict })
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            Task {
                do { let n = try await HXAlarms.shared.enqueue(items); call.resolve(["scheduled": n]) }
                catch { call.reject("Réveil : \(error.localizedDescription)") }
            }
            return
        }
        #endif
        call.resolve(["scheduled": 0])
    }

    /// Fait écouter le son puis la phrase (bouton « Écouter » des réglages) : lecture directe, sans fichier,
    /// pour entendre aussi la voix sur les iPhone sans iOS 26
    @objc func preview(_ call: CAPPluginCall) {
        let phrase = call.getString("phrase") ?? "", sound = call.getString("sound") ?? "clairon", voice = call.getString("voice") ?? "thomas"
        DispatchQueue.main.async {
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
            try? AVAudioSession.sharedInstance().setActive(true)
            self.speaker.stopSpeaking(at: .immediate)
            if phrase.isEmpty { self.pending = nil } else {
                let u = AVSpeechUtterance(string: phrase)
                u.voice = HXAlarmAudio.voice(voice)
                u.rate = 0.5
                self.pending = u
            }
            if let url = Bundle.main.url(forResource: sound == "doux" ? "hx-doux" : "hx-clairon", withExtension: "wav"), let p = try? AVAudioPlayer(contentsOf: url) {
                self.player = p
                p.delegate = self
                p.play()
            } else { self.speakPending() }
            call.resolve()
        }
    }
    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { speakPending() }
    private func speakPending() { if let u = pending { pending = nil; speaker.speak(u) } }
}

/// Une sonnerie : date, titre (écran verrouillé), phrase dite après le son, son, voix, sommeil léger (montre)
struct HXAlarmItem {
    let id: String
    let at: Date
    let title: String
    let phrase: String
    let sound: String
    let voice: String
    var smart: Bool = false
    var window: Int = 30

    init(id: String, at: Date, title: String, phrase: String, sound: String, voice: String) {
        self.id = id; self.at = at; self.title = title; self.phrase = phrase; self.sound = sound; self.voice = voice
    }
    init?(dict d: [String: Any]) {
        guard let id = d["id"] as? String, let ms = (d["at"] as? NSNumber)?.doubleValue else { return nil }
        self.id = id
        self.at = Date(timeIntervalSince1970: ms / 1000)
        self.title = d["title"] as? String ?? "Réveil"
        self.phrase = d["phrase"] as? String ?? ""
        self.sound = d["sound"] as? String ?? "clairon"
        self.voice = d["voice"] as? String ?? "thomas"
        self.smart = d["smart"] as? Bool ?? false
        self.window = (d["window"] as? NSNumber)?.intValue ?? 30
    }
    var watchDict: [String: Any] { ["id": id, "at": at.timeIntervalSince1970 * 1000, "title": title, "phrase": phrase, "smart": smart, "window": window] }
}

/// Fabrication du son : fichier du clairon (ou doux) suivi de la phrase synthétisée, au même format
enum HXAlarmAudio {
    private static var keep: AVSpeechSynthesizer?

    static func render(_ item: HXAlarmItem, name: String) async throws -> URL {
        let dir = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Sounds", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: out)
        guard let baseURL = Bundle.main.url(forResource: item.sound == "doux" ? "hx-doux" : "hx-clairon", withExtension: "wav") else {
            throw NSError(domain: "HXAlarm", code: 1, userInfo: [NSLocalizedDescriptionKey: "Son du réveil introuvable"])
        }
        let base = try AVAudioFile(forReading: baseURL)
        let fmt = base.processingFormat
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: fmt.sampleRate, AVNumberOfChannelsKey: fmt.channelCount,
                                       AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false]
        let file = try AVAudioFile(forWriting: out, settings: settings, commonFormat: fmt.commonFormat, interleaved: fmt.isInterleaved)
        if let b = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(base.length)) {
            try base.read(into: b)
            try file.write(from: b)
        }
        if !item.phrase.isEmpty {
            for b in await speak(item.phrase, voice: item.voice) {
                if let c = convert(b, to: fmt) { try file.write(from: c) }
            }
        }
        return out
    }

    /// Voix française : Thomas ou Amélie (qualité améliorée si téléchargée), sinon la voix française par défaut
    static func voice(_ name: String) -> AVSpeechSynthesisVoice? {
        let fr = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("fr") }
        let want = name == "amelie" ? "Amélie" : "Thomas"
        let named = fr.filter { $0.name.contains(want) }.sorted { $0.quality.rawValue > $1.quality.rawValue }
        return named.first ?? AVSpeechSynthesisVoice(language: "fr-FR")
    }

    /// Phrase synthétisée en mémoire (tampons audio), sans la jouer
    static func speak(_ text: String, voice name: String) async -> [AVAudioPCMBuffer] {
        await withCheckedContinuation { (cont: CheckedContinuation<[AVAudioPCMBuffer], Never>) in
            DispatchQueue.main.async {
                let s = AVSpeechSynthesizer()
                keep = s
                let u = AVSpeechUtterance(string: text)
                u.voice = voice(name)
                u.rate = 0.5
                var out: [AVAudioPCMBuffer] = []
                var done = false
                let finish = { if !done { done = true; keep = nil; cont.resume(returning: out) } }
                s.write(u) { buffer in
                    DispatchQueue.main.async {
                        guard let pcm = buffer as? AVAudioPCMBuffer else { return }
                        if pcm.frameLength == 0 { finish(); return }
                        out.append(pcm)
                    }
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 20) { finish() }   // sécurité
            }
        }
    }

    static func convert(_ b: AVAudioPCMBuffer, to f: AVAudioFormat) -> AVAudioPCMBuffer? {
        if b.format == f { return b }
        guard let conv = AVAudioConverter(from: b.format, to: f) else { return nil }
        let cap = AVAudioFrameCount(Double(b.frameLength) * f.sampleRate / b.format.sampleRate) + 1024
        guard let o = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: cap) else { return nil }
        var given = false
        var err: NSError?
        _ = conv.convert(to: o, error: &err) { _, status in
            if given { status.pointee = .endOfStream; return nil }
            given = true
            status.pointee = .haveData
            return b
        }
        return err == nil ? o : nil
    }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct HXAlarmMeta: AlarmMetadata {}

@available(iOS 26.0, *)
final class HXAlarms {
    static let shared = HXAlarms()
    private let key = "hx.alarm.ids"
    // Version 2.3.1 : les demandes sont traitées une par une (la dernière gagne). Avant, deux demandes
    // simultanées au lancement laissaient des sonneries orphelines que la désactivation n'annulait plus.
    private var running = false
    private var wanted: [HXAlarmItem]?
    private var waiters: [CheckedContinuation<Int, Error>] = []
    private let lock = NSLock()

    func enqueue(_ items: [HXAlarmItem]) async throws -> Int {
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Int, Error>) in
            lock.lock(); wanted = items; waiters.append(c); let start = !running; running = true; lock.unlock()
            if start { Task { await self.drain() } }
        }
    }
    private func drain() async {
        while true {
            lock.lock(); guard let items = wanted else { running = false; lock.unlock(); return }
            wanted = nil; let ws = waiters; waiters = []; lock.unlock()
            do { let n = try await replace(items); ws.forEach { $0.resume(returning: n) } }
            catch { ws.forEach { $0.resume(throwing: error) } }
        }
    }

    /// Annule TOUTES les sonneries de l'app (y compris d'anciennes orphelines) ; renvoie le nombre annulé
    @discardableResult
    func cancelAll() -> Int {
        let m = AlarmManager.shared
        var ids = Set((UserDefaults.standard.stringArray(forKey: key) ?? []).compactMap { UUID(uuidString: $0) })
        let all = (try? m.alarms) ?? []
        for a in all { ids.insert(a.id) }
        for u in ids { try? m.cancel(id: u) }
        UserDefaults.standard.set([String](), forKey: key)
        return ids.count
    }

    /// Annule les sonneries de l'app puis programme la nouvelle liste ; renvoie le nombre programmé
    private func replace(_ items: [HXAlarmItem]) async throws -> Int {
        let m = AlarmManager.shared
        cancelAll()
        if items.isEmpty { return 0 }
        if m.authorizationState == .notDetermined { _ = try await m.requestAuthorization() }
        guard m.authorizationState == .authorized else { return 0 }
        var ids: [String] = []
        for it in items where it.at > Date() {
            lock.lock(); let newer = wanted != nil; lock.unlock()
            if newer { break }                      // une demande plus récente arrive : elle refera tout
            let name = "hx-alarm-\(it.id).caf"
            _ = try? await HXAlarmAudio.render(it, name: name)
            let stop = AlarmButton(text: "Je me lève", textColor: .white, systemImageName: "figure.run")
            let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: it.title), stopButton: stop)
            let attrs = AlarmAttributes<HXAlarmMeta>(presentation: AlarmPresentation(alert: alert), tintColor: .orange)
            let id = UUID()
            let cfg = AlarmManager.AlarmConfiguration<HXAlarmMeta>(schedule: .fixed(it.at), attributes: attrs, sound: .named(name))
            _ = try await m.schedule(id: id, configuration: cfg)
            ids.append(id.uuidString)
            UserDefaults.standard.set(ids, forKey: key)   // enregistré au fur et à mesure
        }
        return ids.count
    }
}
#endif
