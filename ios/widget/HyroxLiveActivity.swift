// Live Activity Hyrox Coach : écran verrouillé et Dynamic Island pendant une séance.
// Les compteurs tournent seuls (aucune mise à jour nécessaire chaque seconde).
// Le bouton pointe le relais suivant (même effet qu'un tap sur la montre).
import WidgetKit
import SwiftUI
import ActivityKit
import AppIntents

@main
struct HyroxWidgetBundle: WidgetBundle {
    var body: some Widget { HyroxLiveActivity() }
}

private let zoneColors: [Color] = [.gray, Color(red: 0.04, green: 0.52, blue: 1), .green, .orange, .red]
private func tone(_ t: String) -> Color { t == "A" ? .orange : t == "B" ? Color(red: 0.04, green: 0.52, blue: 1) : t == "red" ? .red : t == "green" ? .green : Color(white: 0.3) }
private func d(_ s: Double) -> Date { Date(timeIntervalSince1970: s) }

struct HyroxLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: HXLiveAttributes.self) { ctx in
            LockScreenView(st: ctx.state, sid: ctx.attributes.sid)
                .padding(14)
                .activityBackgroundTint(Color.black.opacity(0.85))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { ctx in
            let st = ctx.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(st.title).font(.headline).lineLimit(1)
                        if !st.relW.isEmpty { Text(st.relW).font(.caption).foregroundStyle(.secondary) }
                    }
                }
                DynamicIslandExpandedRegion(.trailing) { HRBadge(st: st) }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        TimersRow(st: st)
                        TapButton(st: st, sid: ctx.attributes.sid)
                    }
                }
            } compactLeading: {
                Text(st.relS > 0 ? d(st.relS) : d(st.seg0 > 0 ? st.seg0 : st.t0), style: .timer).monospacedDigit().frame(maxWidth: 52)
            } compactTrailing: {
                Text(st.bpm > 0 ? "♥\(st.bpm)" : "♥").foregroundStyle(st.zone > 0 ? zoneColors[st.zone - 1] : .white).monospacedDigit()
            } minimal: {
                Text(st.bpm > 0 ? "\(st.bpm)" : "♥").foregroundStyle(st.zone > 0 ? zoneColors[st.zone - 1] : .white)
            }
        }
    }
}

struct HRBadge: View {
    let st: HXLiveAttributes.ContentState
    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            Text(st.bpm > 0 ? "\(st.bpm)" : "--").font(.title2).bold().monospacedDigit().foregroundStyle(st.zone > 0 ? zoneColors[st.zone - 1] : .white)
            Text(st.zone > 0 ? "♥ Zone \(st.zone)" : "♥").font(.caption2).foregroundStyle(.secondary)
        }
    }
}

struct TimersRow: View {
    let st: HXLiveAttributes.ContentState
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            if st.relS > 0 {
                Text(d(st.relS), style: .timer).font(.system(size: 34, weight: .heavy)).monospacedDigit()
                if st.relT > 0 { Text("/ " + String(format: "%d:%02d", Int(st.relT) / 60, Int(st.relT) % 60)).font(.footnote).foregroundStyle(.secondary) }
            } else if st.seg0 > 0 {
                Text(d(st.seg0), style: .timer).font(.system(size: 34, weight: .heavy)).monospacedDigit()
            }
            Spacer()
            if st.done { Text("Terminé").font(.headline) }
            else { Text(d(st.t0), style: .timer).font(.headline).monospacedDigit().foregroundStyle(.secondary) }
        }
    }
}

struct TapButton: View {
    let st: HXLiveAttributes.ContentState
    let sid: String
    var body: some View {
        if !st.btnId.isEmpty && !st.done {
            Button(intent: HXTapIntent(sid: sid, action: st.btnId)) {
                Text(st.btnLabel).font(.headline).frame(maxWidth: .infinity)
            }
            .tint(tone(st.btnTone))
        }
    }
}

struct LockScreenView: View {
    let st: HXLiveAttributes.ContentState
    let sid: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(st.title).font(.headline).lineLimit(1)
                    Text([st.relW, st.sub].filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                HRBadge(st: st)
            }
            TimersRow(st: st)
            if st.relS > 0 && st.relT > 0 && !st.done {
                ProgressView(timerInterval: d(st.relS)...d(st.relS + st.relT), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                    .tint(.orange)
            }
            if !st.next.isEmpty { Text(st.next).font(.caption2).foregroundStyle(.secondary).lineLimit(1) }
            TapButton(st: st, sid: sid)
        }
        .foregroundStyle(.white)
    }
}
