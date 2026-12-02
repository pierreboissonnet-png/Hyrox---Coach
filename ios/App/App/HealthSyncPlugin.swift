// Pont entre l'app web (JavaScript) et la synchronisation Santé native.
// Côté web : window.Capacitor.Plugins.HealthSync.configure / requestAuthorization / syncNow / status
import Foundation
import Capacitor

@objc(HealthSyncPlugin)
public class HealthSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthSyncPlugin"
    public let jsName = "HealthSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncNow", returnType: CAPPluginReturnPromise),
    ]

    @objc func status(_ call: CAPPluginCall) {
        let h = HealthSync.shared
        var r: [String: Any] = ["available": h.isAvailable, "configured": h.isConfigured]
        if let d = h.lastSync { r["lastSync"] = ISO8601DateFormatter().string(from: d) }
        call.resolve(r)
    }
    /// endpoint = URL de la fonction health-sync ; token = jeton personnel (créé par l'app web)
    @objc func configure(_ call: CAPPluginCall) {
        guard let endpoint = call.getString("endpoint"), let token = call.getString("token") else { call.reject("endpoint et token requis"); return }
        HealthSync.shared.configure(endpoint: endpoint, token: token)
        HealthSync.shared.enableBackgroundDelivery()
        WatchBridge.shared.pushConfig()   // la montre reçoit le nouveau jeton
        call.resolve(["configured": true])
    }
    @objc func requestAuthorization(_ call: CAPPluginCall) {
        Task {
            do { try await HealthSync.shared.requestAuthorization(); call.resolve(["ok": true]) }
            catch { call.reject("Autorisation Santé impossible : \(error.localizedDescription)") }
        }
    }
    @objc func syncNow(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try await HealthSync.shared.sync()) }
            catch { call.reject("Synchro Santé impossible : \(error.localizedDescription)") }
        }
    }
}
