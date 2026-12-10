import SwiftUI

struct PlanningView: View {
    @EnvironmentObject var model: ReaderModel
    var onSettings: () -> Void
    @Environment(\.horizontalSizeClass) private var width
    @State private var planning: SavedPlanning?
    @State private var cached = false
    @State private var loading = false
    @State private var error: String?
    @State private var selected: String?
    @State private var archived = false
    @State private var loadToken = UUID()
    var body: some View {
        Group {
            if UIDevice.current.userInterfaceIdiom == .pad && width == .regular {
                NavigationSplitView {
                    content.navigationTitle("Planning").toolbar { planningControls }
                } detail: {
                    if let planning, let selected { NavigationStack { PlanningDetail(itemID: selected, planning: planning) } }
                    else { ContentUnavailableView("Planning", systemImage: "checklist") }
                }
            } else {
                NavigationStack { content.navigationTitle("Planning").toolbar { planningControls } }
            }
        }
        .task(id: model.snapshot?.refreshedAt) { await load() }
        .sheet(isPresented: $archived) { if let planning { PlanningArchive(planning: planning) } }
    }
    @ViewBuilder var content: some View {
        if let planning {
            PlanningList(planning: planning, selection: UIDevice.current.userInterfaceIdiom == .pad && width == .regular ? { selected = $0 } : nil)
                .safeAreaInset(edge: .bottom) { if cached { Label("Saved local copy", systemImage: "icloud.slash").font(.caption).foregroundStyle(.secondary).padding(6) } }
                .refreshable { await load() }
        } else if loading { ProgressView("Loading Planning…").frame(maxWidth: .infinity, maxHeight: .infinity) }
        else { ContentUnavailableView { Label("Planning unavailable", systemImage: "checklist") } description: { Text(error ?? "Refresh after Planning has synced from your Mac.") } actions: { Button("Retry") { Task { await load() } } } }
    }
    @ToolbarContentBuilder var planningControls: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) { Menu { ForEach(model.manifest?.graphs ?? []) { graph in Button(graph.name) { Task { await model.select(graph) } } } } label: { Image(systemName: "square.stack.3d.up") }.accessibilityLabel("Switch graph") }
        ToolbarItemGroup(placement: .topBarTrailing) { Button { Task { await load() } } label: { Image(systemName: "arrow.clockwise") }.disabled(loading).accessibilityLabel("Refresh Planning"); Button(action: onSettings) { Image(systemName: "gearshape") }.accessibilityLabel("Settings") }
        ToolbarItem(placement: .topBarTrailing) { Button { archived = true } label: { Image(systemName: "archivebox") }.accessibilityLabel("Archived").disabled(planning == nil) }
    }
    func load() async {
        guard let graph = model.snapshot?.graph, let library = model.manifest?.libraryId else { return }
        let ticket = UUID(); loadToken = ticket
        loading = true; error = nil
        do {
            let result = try await model.repository.planning(graph: graph, libraryID: library)
            guard loadToken == ticket, !Task.isCancelled, model.snapshot?.graph.id == graph.id, model.manifest?.libraryId == library else { return }
            planning = result.0; cached = result.1
        } catch { if loadToken == ticket, !Task.isCancelled { self.error = error.localizedDescription; cached = planning != nil } }
        if loadToken == ticket { loading = false }
    }
}
private struct PlanningList: View {
    let planning: SavedPlanning
    let selection: ((String) -> Void)?
    @State private var search = ""
    @State private var folded: Set<String> = []
    private let labels = ["A": "Important & Urgent", "B": "Urgent", "C": "Important", "D": "Later"]
    var body: some View {
        let refs = planning.references
        List {
            if !planning.priorities.isEmpty {
                Section {
                    ForEach(planning.priorities) { item in link(item, refs: refs) }
                } header: {
                    Label("Priorities", systemImage: "pin.fill").textCase(nil)
                }
            }
            ForEach(["A", "B", "C", "D"], id: \.self) { section in
                let tasks = planning.tasks(section: section, query: search)
                if !tasks.isEmpty {
                    Section {
                        if !folded.contains(section) || !search.isEmpty {
                            ForEach(tasks) { item in link(item, refs: refs) }
                        }
                    } header: {
                        Button {
                            if folded.contains(section) { folded.remove(section) } else { folded.insert(section) }
                        } label: {
                            HStack {
                                Image(systemName: "chevron.right").rotationEffect(.degrees(folded.contains(section) && search.isEmpty ? 0 : 90)).frame(width: 16)
                                Text(labels[section]!)
                                Spacer()
                                Text("\(tasks.count)")
                            }.foregroundStyle(color(section))
                        }.buttonStyle(.plain).textCase(nil)
                    }
                }
            }
            if !search.isEmpty && ["A", "B", "C", "D"].allSatisfy({ planning.tasks(section: $0, query: search).isEmpty }) {
                Text("No matching tasks").foregroundStyle(.secondary)
            } else if planning.items.allSatisfy({ $0.status != "active" }) {
                Text("No active items").foregroundStyle(.secondary)
            }
        }
        .listStyle(.insetGrouped)
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search tasks")
    }

    func color(_ section: String) -> Color { section == "A" ? .red : section == "B" ? .orange : section == "C" ? .green : .secondary }
    @ViewBuilder func link(_ item: PlanningItem, refs: [String: String]) -> some View {
        if let selection { Button { selection(item.id) } label: { PlanningRow(item: item, planning: planning, refs: refs) }.buttonStyle(.plain) }
        else { NavigationLink { PlanningDetail(itemID: item.id, planning: planning) } label: { PlanningRow(item: item, planning: planning, refs: refs) } }
    }
}
private struct PlanningRow: View {
    let item: PlanningItem
    let planning: SavedPlanning
    let refs: [String: String]
    var body: some View {
        HStack(spacing: 10) {
            Text(refs[item.id] ?? item.lastReference ?? "").font(.caption.bold()).foregroundStyle(.tint)
            Text(item.title).fontWeight(item.kind == "priority" ? .semibold : .regular).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            if let parent = planning.items.first(where: { $0.id == item.parentId }) { Text((refs[parent.id] ?? parent.lastReference ?? "") + (parent.status == "active" ? "" : " ⚑")).font(.caption).padding(4).background(.quaternary, in: RoundedRectangle(cornerRadius: 4)).accessibilityLabel("Priority \(parent.title)") }
            PlanningSignal(updatedAt: item.updatedAt)
        }.padding(.vertical, 6)
    }
}
private struct PlanningSignal: View {
    let updatedAt: String
    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { clock in
            let bars = PlanningRecency.bars(updatedAt, now: clock.date)
            HStack(alignment: .bottom, spacing: 2) { ForEach(1...4, id: \.self) { index in RoundedRectangle(cornerRadius: 1).fill(index <= bars ? (bars > 2 ? Color.green : bars == 2 ? Color.yellow : Color.red) : Color.secondary.opacity(0.2)).frame(width: 3, height: CGFloat(index * 3 + 1)) } }.accessibilityElement(children: .ignore).accessibilityLabel("Updated \(ReaderDate.display(updatedAt))")
        }
    }
}
private struct PlanningDetail: View {
    @EnvironmentObject var model: ReaderModel
    let itemID: String
    let planning: SavedPlanning
    var body: some View {
        if let item = planning.items.first(where: { $0.id == itemID }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack { Text(planning.reference(item)).font(.subheadline.bold()).foregroundStyle(.tint); Text(item.kind == "priority" ? "Priority" : "Task").foregroundStyle(.secondary); if item.status != "active" { Text(item.status.capitalized).foregroundStyle(.secondary) }; Spacer(); PlanningSignal(updatedAt: item.updatedAt) }
                    Text(item.title).font(.title.bold())
                    VStack(alignment: .leading, spacing: 4) { timestamp("Created", item.createdAt); timestamp("Updated", item.updatedAt) }.font(.caption).foregroundStyle(.secondary)
                    if !item.summary.isEmpty { Text(item.summary) }
                    if !item.situation.isEmpty { VStack(alignment: .leading, spacing: 8) { Text("Latest situation").font(.headline); Text(item.situation) }.padding().frame(maxWidth: .infinity, alignment: .leading).background(.quaternary, in: RoundedRectangle(cornerRadius: 12)) }
                    Text("Context timeline").font(.headline)
                    LazyVStack(alignment: .leading, spacing: 20) { ForEach(item.timeline.reversed()) { context in
                        VStack(alignment: .leading, spacing: 8) { timestamp("", context.at).font(.caption).foregroundStyle(.secondary); Text(context.text); ForEach(Array(context.sources.enumerated()), id: \.offset) { _, source in sourceLink(source) } }
                    } }
                }.padding().frame(maxWidth: 760, alignment: .leading).frame(maxWidth: .infinity)
            }.navigationTitle(planning.reference(item)).navigationBarTitleDisplayMode(.inline)
        } else { ContentUnavailableView("Item unavailable", systemImage: "checklist") }
    }
    func timestamp(_ label: String, _ value: String) -> some View {
        Text(label + (label.isEmpty ? "" : " ") + (PlanningRecency.date(value)?.formatted(date: .abbreviated, time: .shortened) ?? "Unknown"))
    }
    @ViewBuilder func sourceLink(_ source: PlanningSource) -> some View {
        if source.graphId == model.snapshot?.graph.id, source.type == "artifact", let artifact = model.snapshot?.artifacts.first(where: { $0.id == source.id && $0.deletedAt == nil }) {
            NavigationLink { ArtifactReader(artifact: artifact) } label: { Label(artifact.title, systemImage: "doc.text").font(.subheadline) }.buttonStyle(.bordered).clipShape(Capsule())
        } else if source.graphId == model.snapshot?.graph.id, source.type == "node", let topic = model.snapshot?.activeTopics.first(where: { $0.id == source.id || $0.uuid == source.id }) {
            NavigationLink { TopicDetail(topic: topic).navigationTitle(topic.title) } label: { Label(topic.title, systemImage: "square.grid.3x3").font(.subheadline) }.buttonStyle(.bordered).clipShape(Capsule())
        } else if source.type == "url", let raw = source.url, let url = URL(string: raw), ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.user == nil, url.password == nil {
            Link(destination: url) { Label(source.title ?? url.host ?? "Source", systemImage: "arrow.up.right").font(.subheadline) }.buttonStyle(.bordered).clipShape(Capsule())
        } else { Text(source.title ?? "Source unavailable").font(.caption).foregroundStyle(.secondary) }
    }
}
private struct PlanningArchive: View {
    @Environment(\.dismiss) private var dismiss
    let planning: SavedPlanning
    @State private var search = ""
    @State private var kind = ""
    @State private var outcome = ""
    @State private var limit = 30
    var body: some View {
        let rows = planning.archived(query: search, kind: kind, status: outcome)
        NavigationStack {
            List { ForEach(Array(rows.prefix(limit))) { item in NavigationLink { PlanningDetail(itemID: item.id, planning: planning) } label: { VStack(alignment: .leading, spacing: 5) { Text(item.title); Text("\(planning.reference(item)) · \(item.kind.capitalized) · \(item.status.capitalized)").font(.caption).foregroundStyle(.secondary) } } }; if rows.count > limit { Button("Load more") { limit += 30 } } }
                .searchable(text: $search, prompt: "Search archived items").navigationTitle("Archived")
                .toolbar { ToolbarItem(placement: .topBarLeading) { Menu { Picker("Type", selection: $kind) { Text("All types").tag(""); Text("Tasks").tag("task"); Text("Priorities").tag("priority") }; Picker("Outcome", selection: $outcome) { Text("All outcomes").tag(""); Text("Completed").tag("completed"); Text("Abandoned").tag("abandoned") } } label: { Image(systemName: "line.3.horizontal.decrease.circle") }.accessibilityLabel("Filter archived items") }; ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() } } }
                .onChange(of: search) { _, _ in limit = 30 }.onChange(of: kind) { _, _ in limit = 30 }.onChange(of: outcome) { _, _ in limit = 30 }
        }
    }
}
