// Pont JavaScript ↔ Live Activity et Apple Watch.
// Côté web : window.Capacitor.Plugins.HXLive.update({ sid, name, view, bpm, zone }) / end() / watchStatus()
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
}
