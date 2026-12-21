// Widgets Hyrox Coach, communs à l'iPhone (écran d'accueil, écran verrouillé) et à l'Apple Watch (complications).
//  · « Compte à rebours » : J-X avant la prochaine course
//  · « Séance du jour » : la séance prévue par le plan (et le J-X sur le grand format)
// Les données viennent de l'App Group (HXGlance) ; la frise prépare une entrée par jour pour 8 jours,
// le widget reste donc juste même si l'app n'est pas rouverte pendant plusieurs jours.
import WidgetKit
import SwiftUI

@main
struct HyroxWidgetBundle: WidgetBundle {
    var body: some Widget {
        HyroxCountdownWidget()
        HyroxTodayWidget()
        #if os(iOS)
        HyroxLiveActivity()
        #endif
    }
}

// MARK: Frise

struct HXEntry: TimelineEntry {
    let date: Date
    let g: HXGlance?
    var days: Int? { g?.daysToRace(at: date) }
    var today: [HXGlance.Day] { g?.sessions(at: date) ?? [] }
    /// Séance principale du jour (la première qui n'est pas un repos)
    var main: HXGlance.Day? { today.first { !$0.rest } ?? today.first }
}

struct HXProvider: TimelineProvider {
    func placeholder(in context: Context) -> HXEntry { HXEntry(date: Date(), g: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (HXEntry) -> Void) {
        let g: HXGlance? = context.isPreview ? (HXGlance.load() ?? HXGlance.sample) : HXGlance.load()
        completion(HXEntry(date: Date(), g: g))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<HXEntry>) -> Void) {
        let g = HXGlance.load(), cal = Calendar.current, now = Date()
        var entries = [HXEntry(date: now, g: g)]
        var day = cal.startOfDay(for: now)
        for _ in 0..<8 {
            day = cal.date(byAdding: .day, value: 1, to: day) ?? day.addingTimeInterval(86400)
            entries.append(HXEntry(date: day, g: g))
        }
        completion(Timeline(entries: entries, policy: .after(day)))
    }
}

private let hxOrange = Color(red: 1, green: 0.70, blue: 0.25)
private let hxInk = Color(red: 0.067, green: 0.082, blue: 0.11)      // #11151C, fond de l'icône
private let hxSoft = Color(red: 0.72, green: 0.75, blue: 0.80)

private func shortDate(_ iso: String) -> String {
    guard let d = HXGlance.date(iso) else { return "" }
    let f = DateFormatter(); f.locale = Locale(identifier: "fr_FR"); f.dateFormat = "d MMM"
    return f.string(from: d)
}
private func sessionLine(_ d: HXGlance.Day?) -> String {
    guard let d else { return "Rien de prévu" }
    if d.rest { return "Repos" }
    return d.done ? "✓ " + d.title : d.title
}

// MARK: Compte à rebours

struct HyroxCountdownWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "hx.countdown", provider: HXProvider()) { e in
            CountdownView(e: e).containerBackground(for: .widget) { hxInk }
        }
        .configurationDisplayName("Compte à rebours")
        .description("Les jours restants avant ta prochaine course.")
        #if os(watchOS)
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
        #else
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
        #endif
    }
}

struct CountdownView: View {
    let e: HXEntry
    @Environment(\.widgetFamily) var family
    var body: some View {
        let r = e.g?.race, n = e.days
        switch family {
        case .accessoryInline:
            if let r, let n { Text("\(hxCountdown(n)) · \(r.name)") } else { Text("Hyrox · aucune course") }
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                if let n {
                    VStack(spacing: -2) {
                        Text(n == 0 ? "JOUR" : "J-").font(.system(size: 10, weight: .bold))
                        Text(n == 0 ? "J" : "\(n)").font(.system(size: n >= 100 ? 17 : 21, weight: .heavy)).minimumScaleFactor(0.6)
                    }
                } else { Image(systemName: "flag.checkered") }
            }
            .widgetAccentable()
        #if os(watchOS)
        case .accessoryCorner:
            Text(n.map(hxCountdown) ?? "–").font(.system(size: 16, weight: .heavy))
                .widgetCurvesContent()
                .widgetLabel { Text(r?.name ?? "Hyrox Coach") }
        #endif
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(r?.name ?? "Hyrox Coach").font(.headline).lineLimit(1).widgetAccentable()
                if let r, let n {
                    Text(hxCountdown(n)).font(.system(size: 22, weight: .heavy))
                    Text([shortDate(r.date), r.type].filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption2).lineLimit(1)
                } else { Text("Ajoute ta prochaine course dans l'app").font(.caption2).lineLimit(2) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 4) {
                Text("PROCHAINE COURSE").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(hxOrange)
                Spacer(minLength: 0)
                if let r, let n {
                    Text(hxCountdown(n)).font(.system(size: 40, weight: .heavy)).minimumScaleFactor(0.6).lineLimit(1)
                    Text(r.name).font(.subheadline.weight(.semibold)).lineLimit(2)
                    Text(shortDate(r.date) + (r.goal.isEmpty ? "" : " · obj. " + r.goal)).font(.caption2).foregroundStyle(hxSoft).lineLimit(1)
                } else {
                    Text("Aucune course").font(.headline)
                    Text("Ajoute-la dans Hyrox Coach").font(.caption2).foregroundStyle(hxSoft)
                }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

// MARK: Séance du jour

struct HyroxTodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "hx.today", provider: HXProvider()) { e in
            TodayView(e: e).containerBackground(for: .widget) { hxInk }
        }
        .configurationDisplayName("Séance du jour")
        .description("La séance prévue par ton plan aujourd'hui.")
        #if os(watchOS)
        .supportedFamilies([.accessoryRectangular, .accessoryInline])
        #else
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
        #endif
    }
}

struct TodayView: View {
    let e: HXEntry
    @Environment(\.widgetFamily) var family
    var body: some View {
        let s = e.main
        switch family {
        case .accessoryInline:
            Text(e.g == nil ? "Hyrox · ouvre l'app" : sessionLine(s))
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("AUJOURD'HUI").font(.system(size: 10, weight: .bold)).widgetAccentable()
                Text(e.g == nil ? "Ouvre Hyrox Coach" : sessionLine(s)).font(.headline).lineLimit(2)
                if let s, !s.rest, !s.detail.isEmpty { Text(s.detail).font(.caption2).lineLimit(1) }
                else if let n = e.days, let r = e.g?.race { Text("\(hxCountdown(n)) · \(r.name)").font(.caption2).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        #if os(iOS)
        case .systemMedium:
            HStack(alignment: .top, spacing: 14) {
                TodayBlock(e: e)
                if let r = e.g?.race, let n = e.days {
                    Divider().overlay(Color.white.opacity(0.2))
                    VStack(alignment: .leading, spacing: 3) {
                        Text("COURSE").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(hxOrange)
                        Spacer(minLength: 0)
                        Text(hxCountdown(n)).font(.system(size: 34, weight: .heavy)).minimumScaleFactor(0.6).lineLimit(1)
                        Text(r.name).font(.caption.weight(.semibold)).lineLimit(2)
                        Text(shortDate(r.date)).font(.caption2).foregroundStyle(hxSoft)
                    }
                    .frame(width: 104, alignment: .leading)
                }
            }
            .foregroundStyle(.white)
        #endif
        default:
            TodayBlock(e: e).foregroundStyle(.white)
        }
    }
}

struct TodayBlock: View {
    let e: HXEntry
    var body: some View {
        let s = e.main, more = max(0, e.today.filter { !$0.rest }.count - 1)
        VStack(alignment: .leading, spacing: 4) {
            Text("AUJOURD'HUI").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(Color(red: 0.04, green: 0.52, blue: 1))
            Spacer(minLength: 0)
            if e.g == nil {
                Text("Ouvre Hyrox Coach").font(.headline)
                Text("pour afficher ton plan").font(.caption2).foregroundStyle(hxSoft)
            } else if let s, s.rest {
                Image(systemName: "leaf.fill").foregroundStyle(.green)
                Text("Repos").font(.title3.weight(.bold))
                Text("Récupération, étirements").font(.caption2).foregroundStyle(hxSoft)
            } else if let s {
                Text(s.title).font(.headline).lineLimit(3).strikethrough(s.done)
                Text(s.done ? "✓ Séance validée" : s.detail).font(.caption2).foregroundStyle(s.done ? .green : hxSoft).lineLimit(1)
                if more > 0 { Text("+ \(more) autre\(more > 1 ? "s" : "")").font(.caption2).foregroundStyle(hxSoft) }
            } else {
                Text("Rien de prévu").font(.headline)
                Text("Ouvre l'app pour mettre à jour").font(.caption2).foregroundStyle(hxSoft).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
