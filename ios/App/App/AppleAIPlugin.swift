// Apple Intelligence (modèle de langage de l'iPhone, framework Foundation Models, iOS 26).
// Disponible sur iPhone 15 Pro et plus récents, avec Apple Intelligence activée dans Réglages.
// Le texte est généré sur l'appareil : aucune donnée n'est envoyée.
// Côté web : window.Capacitor.Plugins.AppleAI.status() / generate({ instructions, prompt })
import Foundation
import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif

@objc(AppleAIPlugin)
public class AppleAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleAIPlugin"
    public let jsName = "AppleAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
    ]

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let a = SystemLanguageModel.default.availability
            if case .available = a { call.resolve(["available": true]) }
            else { call.resolve(["available": false, "reason": String(describing: a)]) }
            return
        }
        #endif
        call.resolve(["available": false, "reason": "iOS 26 et Apple Intelligence requis"])
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let prompt = call.getString("prompt"), !prompt.isEmpty else { call.reject("prompt requis"); return }
        let instructions = call.getString("instructions") ?? ""
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let session = LanguageModelSession(instructions: instructions)
                    let r = try await session.respond(to: prompt)
                    call.resolve(["text": r.content])
                } catch { call.reject("Apple Intelligence : \(error.localizedDescription)") }
            }
            return
        }
        #endif
        call.reject("Apple Intelligence indisponible sur cet iPhone")
    }
}
