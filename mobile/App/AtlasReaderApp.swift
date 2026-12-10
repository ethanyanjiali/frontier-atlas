import SwiftUI
import UniformTypeIdentifiers

enum AtlasPalette {
    static let accent = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.62, green: 0.82, blue: 0.70, alpha: 1)
            : UIColor(red: 0.21, green: 0.37, blue: 0.28, alpha: 1)
    })
    static let canvas = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.063, green: 0.071, blue: 0.094, alpha: 1)
            : UIColor(red: 0.957, green: 0.961, blue: 0.973, alpha: 1)
    })
}


@main struct AtlasReaderApp: App {
    @StateObject private var model = ReaderModel()
    var body: some Scene { WindowGroup { ReaderRoot().environmentObject(model).tint(AtlasPalette.accent) } }
}
struct ReaderRoot: View {
    @EnvironmentObject var model: ReaderModel
    @State private var choosing = false
    @State private var settings = false
    @State private var tab = 0
    var body: some View {
        Group {
            if model.manifest == nil {
                VStack(spacing: 24) {
                    Image(systemName: "books.vertical").font(.system(size: 60)).foregroundStyle(.green)
                    Text("Atlas").font(.largeTitle.bold())
                    Text("Your knowledge, wherever you read.").font(.title3)
                    Text("Choose the existing Atlas Data folder in iCloud Drive. This app only reads your library; editing stays on your Mac.").foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Open library", systemImage: "folder") { choosing = true }.buttonStyle(.borderedProminent)
                    if model.busy { ProgressView() }
                    if let message = model.message { Text(message).font(.footnote).foregroundStyle(.secondary) }
                }.padding(32).frame(maxWidth: 520)
            } else {
                if model.snapshot == nil {
                    VStack(spacing: 16) { if model.busy { ProgressView("Loading \(model.selectedGraph?.name ?? "graph") from iCloud…") } else { Text(model.message ?? "Graph unavailable"); Button("Retry") { Task { await model.refresh() } } }; Menu("Switch graph") { ForEach(model.manifest?.graphs ?? []) { graph in Button(graph.name) { Task { await model.select(graph) } } } } }.frame(maxWidth: .infinity, maxHeight: .infinity)
                } else { TabView(selection: $tab) {
                    NavigationStack { WorkspaceView().navigationTitle("Workspace").toolbar { controls } }.tabItem { Label("Workspace", systemImage: "rectangle.split.2x1") }.tag(0)
                    NavigationStack { TopicsView().navigationTitle(model.snapshot?.graph.name ?? "Topics").toolbar { controls } }.tabItem { Label("Topics", systemImage: "square.grid.3x3") }.tag(1)
                    NavigationStack { ArtifactList().navigationTitle("Artifacts").toolbar { controls } }.tabItem { Label("Artifacts", systemImage: "books.vertical") }.tag(2)
                    PlanningView(onSettings: { settings = true }).tabItem { Label("Planning", systemImage: "checklist") }.tag(3)
                }.id(model.navigationIdentity)
                .overlay(alignment: .top) { if model.busy { ProgressView().padding(8).background(.regularMaterial, in: Capsule()) } } }
            }
        }
        .background(AtlasPalette.canvas)
        .task { if UIDevice.current.userInterfaceIdiom == .pad { tab = 1 }; 
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--atlas-fixture"), let url = Bundle.main.url(forResource: "Fixture", withExtension: nil, subdirectory: "Web") { await model.open(url) } else { await model.open() }
            #else
            await model.open()
            #endif
        }
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.folder]) { result in if case .success(let url) = result { Task { await model.open(url) } } }
        .sheet(isPresented: $settings) { NavigationStack { Form {
            Section("Library") { Label("Read-only", systemImage: "lock"); Button("Choose another Data folder", systemImage: "folder") { settings = false; choosing = true } }
            if let snapshot = model.snapshot { Section("Local copy") { Text("Refreshed \(snapshot.refreshedAt.formatted())"); Text(model.cached ? "Showing a saved local copy. Connect and refresh for changes." : "This is when Atlas read these files, not a guarantee that iCloud has finished syncing.").font(.footnote); Button("Refresh", systemImage: "arrow.clockwise") { Task { await model.refresh() } } } }
            if let message = model.message { Section("Status") { Text(message) } }
            Section { Text("Downloaded files remain available offline. Files are cached on this device when opened. Read/star status, journals, Understanding and source files are never changed here.").font(.footnote) }
        }.navigationTitle("Settings").toolbar { Button("Done") { settings = false } } } }
    }
    @ToolbarContentBuilder var controls: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) { Menu { ForEach(model.manifest?.graphs ?? []) { graph in Button(graph.name) { Task { await model.select(graph) } } } } label: { Image(systemName: "square.stack.3d.up") }.accessibilityLabel("Switch graph") }
        ToolbarItemGroup(placement: .topBarTrailing) { Button { Task { await model.refresh() } } label: { Image(systemName: "arrow.clockwise") }.disabled(model.busy).accessibilityLabel("Refresh library"); Button { settings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("Settings") }
    }
}
struct ArtifactRow: View {
    let artifact: Artifact
    var body: some View { VStack(alignment: .leading, spacing: 6) { HStack { Image(systemName: artifact.isJournal ? "note.text" : "doc.text"); Text(artifact.title).font(.headline); if artifact.read == true { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green) }; if artifact.starred == true { Image(systemName: "star.fill").foregroundStyle(.yellow) } }; if let date = artifact.eventDate { Text(ReaderDate.display(date.value) + (date.estimated == true ? " · Estimated" : "")).font(.caption).foregroundStyle(.secondary) } }.padding(.vertical, 6) }
}
struct ArtifactList: View {
    @EnvironmentObject var model: ReaderModel
    @State private var search = ""
    @State private var unread = false
    @State private var starred = false
    var items: [Artifact] { (model.snapshot?.visibleArtifacts ?? []).filter { (!unread || $0.read != true) && (!starred || $0.starred == true) && (search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) || ($0.summary ?? "").localizedCaseInsensitiveContains(search)) }.sorted { $0.createdAt > $1.createdAt } }
    var body: some View { List { ForEach(items) { artifact in NavigationLink { ArtifactReader(artifact: artifact) } label: { ArtifactRow(artifact: artifact) } }; if items.isEmpty { Text("No matching artifacts").foregroundStyle(.secondary) } }.searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search artifacts").toolbar { ToolbarItem(placement: .topBarTrailing) { Menu { Toggle("Unread only", isOn: $unread); Toggle("Starred only", isOn: $starred) } label: { Image(systemName: unread || starred ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle") }.accessibilityLabel("Filter artifacts") } }.refreshable { await model.refresh() } }
}
struct WorkspaceView: View {
    @EnvironmentObject var model: ReaderModel
    var body: some View { List {
        if model.cached { Label("Saved local copy", systemImage: "icloud.slash").foregroundStyle(.secondary) }
        Section("Recently saved") { ForEach(Array((model.snapshot?.visibleArtifacts ?? []).sorted { ($0.keptAt ?? $0.createdAt) > ($1.keptAt ?? $1.createdAt) }.prefix(100))) { item in NavigationLink { ArtifactReader(artifact: item) } label: { ArtifactRow(artifact: item) } } }
        Section("Recent journals") { ForEach(Array((model.snapshot?.artifacts ?? []).filter { $0.isJournal && $0.deletedAt == nil }.sorted { ($0.updatedAt ?? $0.createdAt) > ($1.updatedAt ?? $1.createdAt) }.prefix(20))) { item in NavigationLink { ArtifactReader(artifact: item) } label: { ArtifactRow(artifact: item) } } }
    }.refreshable { await model.refresh() } }
}
