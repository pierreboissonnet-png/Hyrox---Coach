// Live Activity de la séance en cours (écran verrouillé et Dynamic Island).
// Mise à jour par le chrono (app au premier plan) ou par la montre (session d'entraînement « miroir »).
import Foundation
import ActivityKit

final class LiveActivityManager: @unchecked Sendable {
    static let shared = LiveActivityManager()
    private var activity: Activity<HXLiveAttributes>?
    private var last: HXLiveAttributes.ContentState?

    func update(sid: String, name: String, view: [String: Any], bpm: Int, zone: Int) {
        let st = HXLive.state(view: view, bpm: bpm, zone: zone)
        Task { @MainActor in await self.apply(sid: sid, name: name, st: st) }
    }

    @MainActor private func apply(sid: String, name: String, st: HXLiveAttributes.ContentState) async {
        guard ActivityAuthorizationInfo().areActivitiesEnabled, st.t0 > 0 else { return }
        if activity?.attributes.sid != sid {
            // Une autre séance (ou l'app relancée) : on reprend l'activité existante, on termine les autres
            activity = Activity<HXLiveAttributes>.activities.first { $0.attributes.sid == sid }
            for a in Activity<HXLiveAttributes>.activities where a.attributes.sid != sid { await a.end(nil, dismissalPolicy: .immediate) }
        }
        if st.done {
            if let a = activity { await a.end(ActivityContent(state: st, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(20 * 60))) }
            activity = nil; last = nil
            return
        }
        if st == last { return }
        last = st
        let content = ActivityContent(state: st, staleDate: Date().addingTimeInterval(10 * 60))
        if let a = activity { await a.update(content) }
        else { activity = try? Activity.request(attributes: HXLiveAttributes(sid: sid, name: name), content: content, pushType: nil) }
    }

    @MainActor func endAll() async { for a in Activity<HXLiveAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }; activity = nil; last = nil }
}
