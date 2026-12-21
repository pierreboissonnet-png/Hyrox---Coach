// Widgets Hyrox Coach, communs à l'iPhone (écran d'accueil, écran verrouillé) et à l'Apple Watch (complications).
//  · « Compte à rebours » : J-X avant la prochaine course
//  · « Séance du jour » : la séance prévue par le plan (et le J-X sur le format moyen)
//  · « Ma semaine » : séances validées / prévues (anneau), et la semaine complète en grand format
//  · « Forme » : FC au repos du jour (vs moyenne) et ressenti
// Les données viennent de l'App Group (HXGlance) ; la frise prépare une entrée par jour pour 8 jours,
// le widget reste donc juste même si l'app n'est pas rouverte pendant plusieurs jours.
import WidgetKit
import SwiftUI

@main
struct HyroxWidgetBundle: WidgetBundle {
    var body: some Widget {
        HyroxCountdownWidget()
        HyroxTodayWidget()
        HyroxWeekWidget()
        HyroxFormWidget()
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

// MARK: Ma semaine

struct HyroxWeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "hx.week", provider: HXProvider()) { e in
            WeekView(e: e).containerBackground(for: .widget) { hxInk }
        }
        .configurationDisplayName("Ma semaine")
        .description("Les séances validées et prévues cette semaine.")
        #if os(watchOS)
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular])
        #else
        .supportedFamilies([.systemSmall, .systemLarge, .accessoryCircular, .accessoryRectangular])
        #endif
    }
}

private let hxGreen = Color(red: 0.19, green: 0.82, blue: 0.35)
private let dayNames = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]

struct WeekView: View {
    let e: HXEntry
    @Environment(\.widgetFamily) var family
    var body: some View {
        let p = e.g?.weekProgress(at: e.date) ?? (done: 0, planned: 0)
        let frac = p.planned > 0 ? min(1, Double(p.done) / Double(p.planned)) : 0
        switch family {
        case .accessoryCircular:
            Gauge(value: frac) { Text("Sem.") } currentValueLabel: { Text("\(p.done)/\(p.planned)").font(.system(size: 14, weight: .bold)) }
                .gaugeStyle(.accessoryCircularCapacity).widgetAccentable()
        #if os(watchOS)
        case .accessoryCorner:
            Text("\(p.done)/\(p.planned)").font(.system(size: 16, weight: .heavy))
                .widgetCurvesContent()
                .widgetLabel { Gauge(value: frac) { Text("Semaine") }.tint(hxGreen) }
        #endif
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("MA SEMAINE").font(.system(size: 10, weight: .bold)).widgetAccentable()
                Text("\(p.done) / \(p.planned) séances").font(.headline)
                DayDots(e: e, size: 9)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        #if os(iOS)
        case .systemLarge:
            WeekLarge(e: e).foregroundStyle(.white)
        #endif
        default:
            VStack(alignment: .leading, spacing: 6) {
                Text("MA SEMAINE").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(hxGreen)
                Spacer(minLength: 0)
                HStack {
                    ZStack {
                        Circle().stroke(Color.white.opacity(0.15), lineWidth: 8)
                        Circle().trim(from: 0, to: frac).stroke(hxGreen, style: StrokeStyle(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
                        Text("\(p.done)/\(p.planned)").font(.system(size: 17, weight: .heavy)).minimumScaleFactor(0.6)
                    }
                    .frame(width: 64, height: 64)
                    Spacer(minLength: 0)
                }
                Text(p.planned == 0 ? (e.g == nil ? "Ouvre Hyrox Coach" : "Pas de plan cette semaine") : p.done >= p.planned ? "Semaine bouclée 💪" : "\(p.planned - p.done) à faire")
                    .font(.caption.weight(.semibold)).lineLimit(1)
                DayDots(e: e, size: 8)
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

/** Une pastille par jour : verte = validée, pleine = prévue, vide = repos ; le jour courant est entouré */
struct DayDots: View {
    let e: HXEntry
    let size: CGFloat
    var body: some View {
        let today = HXGlance.iso(e.date)
        HStack(spacing: size * 0.6) {
            ForEach(HXGlance.week(of: e.date), id: \.self) { d in
                let k = HXGlance.iso(d), L = (e.g?.days ?? []).filter { $0.date == k && !$0.rest }
                Circle()
                    .fill(L.isEmpty ? Color.clear : L.allSatisfy { $0.done } ? hxGreen : Color.white.opacity(0.45))
                    .overlay(Circle().stroke(Color.white.opacity(k == today ? 0.9 : 0.3), lineWidth: k == today ? 1.5 : 1))
                    .frame(width: size, height: size)
            }
        }
    }
}

#if os(iOS)
struct WeekLarge: View {
    let e: HXEntry
    var body: some View {
        let today = HXGlance.iso(e.date), p = e.g?.weekProgress(at: e.date) ?? (done: 0, planned: 0)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text("MA SEMAINE").font(.system(size: 11, weight: .bold)).tracking(0.6).foregroundStyle(hxGreen)
                Text("\(p.done)/\(p.planned)").font(.caption.weight(.bold))
                Spacer()
                if let r = e.g?.race, let n = e.days { Text("\(hxCountdown(n)) · \(r.name)").font(.caption.weight(.semibold)).foregroundStyle(hxOrange).lineLimit(1) }
            }
            ForEach(Array(HXGlance.week(of: e.date).enumerated()), id: \.offset) { i, d in
                let k = HXGlance.iso(d), L = (e.g?.days ?? []).filter { $0.date == k }
                let main = L.first { !$0.rest } ?? L.first
                HStack(spacing: 10) {
                    Text(dayNames[i]).font(.caption.weight(.bold)).frame(width: 30, alignment: .leading).foregroundStyle(k == today ? hxOrange : hxSoft)
                    if let m = main {
                        Image(systemName: m.rest ? "leaf.fill" : m.done ? "checkmark.circle.fill" : k < today ? "xmark.circle" : "circle")
                            .foregroundStyle(m.rest ? Color.green : m.done ? hxGreen : hxSoft).font(.caption)
                        Text(m.rest ? "Repos" : m.title).font(.subheadline.weight(k == today ? .bold : .regular)).lineLimit(1).strikethrough(m.done && !m.rest)
                        Spacer(minLength: 4)
                        if !m.rest && !m.detail.isEmpty { Text(m.detail).font(.caption2).foregroundStyle(hxSoft) }
                    } else {
                        Text("—").foregroundStyle(hxSoft); Spacer()
                    }
                }
                .padding(.vertical, 3).padding(.horizontal, 6)
                .background(k == today ? Color.white.opacity(0.08) : Color.clear, in: RoundedRectangle(cornerRadius: 8))
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
#endif

// MARK: Forme

struct HyroxFormWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "hx.forme", provider: HXProvider()) { e in
            FormView(e: e).containerBackground(for: .widget) { hxInk }
        }
        .configurationDisplayName("Forme")
        .description("FC au repos du jour comparée à ta moyenne, et ton ressenti.")
        #if os(watchOS)
        .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline])
        #else
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
        #endif
    }
}

struct FormView: View {
    let e: HXEntry
    @Environment(\.widgetFamily) var family
    var body: some View {
        // FC au repos d'hier ou d'avant : moins parlante, mais on l'affiche quand même (mise à jour à l'ouverture de l'app)
        let r = e.g?.rhr, avg = e.g?.rhrAvg, delta = (r != nil && avg != nil) ? r! - avg! : nil
        let f = e.g?.forme ?? ""
        let col: Color = f == "Fatigue" || (delta ?? 0) >= 5 ? .orange : f == "Bonne" || (delta ?? 0) <= -2 ? hxGreen : Color(red: 0.04, green: 0.52, blue: 1)
        switch family {
        case .accessoryInline:
            Text(r.map { "♥ \($0) bpm" + (delta.map { " (\($0 >= 0 ? "+" : "")\($0))" } ?? "") } ?? "♥ FC repos —")
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: -1) {
                    Image(systemName: "heart.fill").font(.system(size: 10))
                    Text(r.map { "\($0)" } ?? "--").font(.system(size: 19, weight: .heavy))
                    if let delta { Text((delta >= 0 ? "+" : "") + "\(delta)").font(.system(size: 9, weight: .semibold)) }
                }
            }
            .widgetAccentable()
        #if os(watchOS)
        case .accessoryCorner:
            Text(r.map { "\($0)" } ?? "--").font(.system(size: 16, weight: .heavy))
                .widgetCurvesContent()
                .widgetLabel { Text(f.isEmpty ? "FC repos" : "Forme " + f.lowercased()) }
        #endif
        default:
            VStack(alignment: .leading, spacing: 4) {
                Text("FORME").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(col)
                Spacer(minLength: 0)
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Image(systemName: "heart.fill").foregroundStyle(.red).font(.caption)
                    Text(r.map { "\($0)" } ?? "--").font(.system(size: 36, weight: .heavy))
                    Text("bpm").font(.caption2).foregroundStyle(hxSoft)
                }
                Text(avg.map { "moyenne \($0)" + (delta.map { $0 == 0 ? "" : " · " + ($0 > 0 ? "+" : "") + "\($0)" } ?? "") } ?? "FC au repos (Santé)").font(.caption2).foregroundStyle(hxSoft).lineLimit(1)
                Text(f.isEmpty ? "Ressenti à noter dans l'app" : "Ressenti : " + f.lowercased()).font(.caption.weight(.semibold)).foregroundStyle(f.isEmpty ? hxSoft : col).lineLimit(1)
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}
