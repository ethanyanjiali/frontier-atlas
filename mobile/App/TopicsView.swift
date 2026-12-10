import SwiftUI

struct TopicsView: View {
    @EnvironmentObject var model: ReaderModel
    @Environment(\.horizontalSizeClass) var sizeClass
    @State private var search = ""
    @State private var tree = false
    @State private var selected: Topic?
    var matches: [Topic] { (model.snapshot?.activeTopics ?? []).filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) } }
    var body: some View {
        Group {
            if UIDevice.current.userInterfaceIdiom == .pad && !tree && search.isEmpty, let snapshot = model.snapshot {
                HStack(spacing: 0) {
                    TileView(payload: snapshot.tileJSON) { id in selected = snapshot.activeTopics.first { $0.id == id } }.frame(maxWidth: .infinity)
                    if sizeClass == .regular, let selected { Divider(); TopicDetail(topic: selected).id(selected.id).frame(width: 370) }
                }
                .sheet(item: Binding(get: { sizeClass == .compact ? selected : nil }, set: { selected = $0 })) { topic in NavigationStack { TopicDetail(topic: topic).navigationTitle(topic.title) } }
            } else {
                List {
                    if search.isEmpty { ForEach(matches.filter { $0.parent == nil }) { topic in TopicBranch(topic: topic, topics: matches, ancestry: []) } }
                    else { ForEach(matches) { topic in NavigationLink { TopicDetail(topic: topic).navigationTitle(topic.title) } label: { VStack(alignment: .leading) { Text(topic.title); Text(model.snapshot?.path(topic.id) ?? "").font(.caption).foregroundStyle(.secondary) } } } }
                }
            }
        }.searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Find a topic")
        .toolbar { if UIDevice.current.userInterfaceIdiom == .pad { ToolbarItem(placement: .bottomBar) { Button { tree.toggle() } label: { Label(tree ? "Tiles" : "Tree", systemImage: tree ? "hexagon" : "list.bullet.indent") } } } }
        .onChange(of: model.snapshot?.graph.id) { _, _ in selected = nil }
    }
}
struct TopicBranch: View {
    let topic: Topic
    let topics: [Topic]
    let ancestry: Set<String>
    @State private var expanded = false
    @State private var opening = false
    var children: [Topic] { topics.filter { $0.parent == topic.id && !ancestry.contains($0.id) } }
    var body: some View {
        HStack(spacing: 8) {
            if !children.isEmpty {
                Button { expanded.toggle() } label: {
                    HStack { Image(systemName: "chevron.right").rotationEffect(.degrees(expanded ? 90 : 0)).frame(width: 20, height: 20); Text(topic.title).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }.frame(minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).frame(maxWidth: .infinity, alignment: .leading).layoutPriority(1).accessibilityLabel("\(expanded ? "Collapse" : "Expand") \(topic.title)")
                Button { opening = true } label: { Image(systemName: "arrow.right.circle").frame(width: 44, height: 44) }.buttonStyle(.plain).accessibilityLabel("Open \(topic.title)")
            } else {
                NavigationLink { TopicDetail(topic: topic).navigationTitle(topic.title) } label: { Label(topic.title, systemImage: "circle").frame(minHeight: 44) }
            }
        }.padding(.leading, CGFloat(min(ancestry.count, 3)) * 12)
        .navigationDestination(isPresented: $opening) { TopicDetail(topic: topic).navigationTitle(topic.title) }
        if expanded { ForEach(children) { child in TopicBranch(topic: child, topics: topics, ancestry: ancestry.union([topic.id])) } }
    }
}
struct TopicDetail: View {
    @EnvironmentObject var model: ReaderModel
    let topic: Topic
    @State private var section = 0
    @AppStorage("includeDescendants") private var descendants = true
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    topicPill("Artifacts", icon: "list.bullet.rectangle", index: 0)
                    topicPill("Journals", icon: "note.text", index: 1)
                    topicPill("Understanding", icon: "book", index: 2)
                    topicPill("Discussions", icon: "bubble.left.and.bubble.right", index: 3)
                }.padding(.horizontal)
            }.fixedSize(horizontal: false, vertical: true)
            if let snapshot = model.snapshot {
                if section == 0 {
                    if snapshot.activeTopics.contains(where: { $0.parent == topic.id }) { Toggle("Include descendant topics", isOn: $descendants).font(.footnote).padding(.horizontal) }
                    List { ForEach(snapshot.artifacts(for: topic.id, descendants: descendants)) { artifact in NavigationLink { ArtifactReader(artifact: artifact) } label: { VStack(alignment: .leading) { ArtifactRow(artifact: artifact); if descendants { Text(artifact.nodeIds.map { snapshot.path($0) }.filter { !$0.isEmpty }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary) } } } }
                    }
                } else if section == 1 {
                    if !snapshot.artifacts.contains(where: { $0.isJournal && $0.deletedAt == nil && $0.nodeIds.contains(topic.id) }) { ContentUnavailableView("No journals yet", systemImage: "note.text", description: Text("Journals saved for this topic on your Mac appear here.")) } else { List { ForEach(snapshot.artifacts.filter { $0.isJournal && $0.deletedAt == nil && $0.nodeIds.contains(topic.id) }.sorted { ($0.updatedAt ?? "") > ($1.updatedAt ?? "") }) { note in NavigationLink { ArtifactReader(artifact: note) } label: { VStack(alignment: .leading) { Text(note.title); Text(ReaderDate.display(note.updatedAt ?? "")).font(.caption).foregroundStyle(.secondary) } } } }
                } } else if section == 3 { SavedDiscussionList(topic: topic)
                } else if let revision = (snapshot.understandings[topic.id] ?? snapshot.understandings[topic.uuid ?? ""])?.revisions.last { MarkdownView(markdown: revision.markdown) }
                else { ContentUnavailableView("No Understanding yet", systemImage: "book", description: Text("Approved Understanding documents from your Mac appear here.")) }
            }
        }.padding(.top, 12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
    func topicPill(_ title: String, icon: String, index: Int) -> some View {
        Button { section = index } label: { Label(title, systemImage: icon) }.buttonStyle(ReaderPillStyle(selected: section == index))
    }

}

struct ReaderPillStyle: ButtonStyle {
    let selected: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.subheadline.weight(selected ? .semibold : .regular))
            .padding(.horizontal, 14).padding(.vertical, 10)
            .foregroundStyle(selected ? Color.white : Color.primary)
            .background(selected ? Color(red: 0.20, green: 0.36, blue: 0.27) : Color.secondary.opacity(0.12), in: Capsule())
            .overlay(Capsule().strokeBorder(selected ? Color.primary.opacity(0.2) : Color.clear, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.7 : 1)
            .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
struct SavedDiscussionList: View {
    @EnvironmentObject var model: ReaderModel
    let topic: Topic
    @State private var threads: [SavedThread] = []
    @State private var loading = true
    @State private var error: String?
    @State private var retry = 0
    var body: some View {
        Group {
            if loading { ProgressView("Loading saved discussions…").frame(maxWidth: .infinity, maxHeight: .infinity) }
            else if let error { ContentUnavailableView { Label("Discussions unavailable", systemImage: "icloud") } description: { Text(error) } actions: { Button("Retry") { retry += 1 } } }
            else if threads.isEmpty { ContentUnavailableView("No saved discussions", systemImage: "bubble.left.and.bubble.right", description: Text("Conversations saved on your Mac appear here after iCloud sync.")) }
            else { List(threads) { thread in
                NavigationLink(thread.title) { MarkdownView(markdown: thread.readableMessages.map { "## " + ($0.role == "user" ? "You" : "Assistant") + "\n\n" + $0.text }.joined(separator: "\n\n---\n\n")).navigationTitle(thread.title).navigationBarTitleDisplayMode(.inline) }
            } }
        }.task(id: retry) {
            loading = true; error = nil
            do { threads = try await model.discussions(topic) } catch { self.error = error.localizedDescription }
            loading = false
        }
    }
}
