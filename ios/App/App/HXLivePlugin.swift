// Pont JavaScript ↔ Live Activity et Apple Watch.
// Côté web : window.Capacitor.Plugins.HXLive.update({ sid, name, view, bpm, zone }) / end() / watchStatus()
//            glance({ race, days }) : données des widgets iPhone et des complications de la montre
import Foundation
import Capacitor

@objc(HXLivePlugin)
public class HXLivePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HXLivePlugin"
    public let jsName = "HXLive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glance", returnType: CAPPluginReturnPromise),
    ]

    @objc func update(_ call: CAPPluginCall) {
        guard let sid = call.getString("sid"), let view = call.options["view"] as? [String: Any] else { call.reject("sid et view requis"); return }
        LiveActivityManager.shared.update(sid: sid, name: call.getString("name") ?? "Séance", view: view, bpm: call.getInt("bpm") ?? 0, zone: call.getInt("zone") ?? 0)
        call.resolve()
    }
    @objc func end(_ call: CAPPluginCall) {
        Task { await LiveActivityManager.shared.endAll(); call.resolve() }
    }
    @objc func watchStatus(_ call: CAPPluginCall) {
        WatchBridge.shared.pushConfig()
        call.resolve(WatchBridge.shared.status)
    }
    /// Prochaine course et séances à venir → widgets (App Group) et complications (montre)
    @objc func glance(_ call: CAPPluginCall) {
        var o: [String: Any] = ["days": call.options["days"] as? [Any] ?? [], "updated": Date().timeIntervalSince1970]
        if let r = call.options["race"] as? [String: Any] { o["race"] = r }
        // Widget « Forme » : FC au repos du jour, moyenne et ressenti (oubliés en 2.1.0 : la FC restait vide)
        for k in ["rhr", "rhrAvg"] { if let v = call.options[k] as? NSNumber { o[k] = v.intValue } }
        if let f = call.options["forme"] as? String { o["forme"] = f }
        guard let data = try? JSONSerialization.data(withJSONObject: o) else { call.reject("données invalides"); return }
        let changed = HXGlance.store(data)
        if changed { WatchBridge.shared.sendGlance(data) }
        call.resolve(["changed": changed])
    }
}
