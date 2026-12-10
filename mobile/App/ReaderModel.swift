import SwiftUI
import CryptoKit

actor ReaderRepository {
    private var root: URL?
    private let cache: URL
    init() {
        cache = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("ReaderCache")
        try? FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
    }
    func connect(_ url: URL) async throws -> LibraryManifest {
        let accessed = url.startAccessingSecurityScopedResource()
        do {
            let manifest = try await CloudRead.retry { try LibraryDecoder.manifest(FolderReader(root: url)) }
            root?.stopAccessingSecurityScopedResource(); root = url
            let bookmark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(bookmark, forKey: "libraryBookmark")
            try JSONEncoder().encode(manifest).write(to: cache.appendingPathComponent("manifest.json"), options: .atomic)
            return manifest
        } catch { if accessed { url.stopAccessingSecurityScopedResource() }; throw error }
    }
    func restore() async throws -> LibraryManifest {
        guard let data = UserDefaults.standard.data(forKey: "libraryBookmark") else { throw ReaderError.unavailable("Choose your Atlas Data folder to begin.") }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
        _ = url.startAccessingSecurityScopedResource(); root = url
        do { return try await CloudRead.retry { try LibraryDecoder.manifest(FolderReader(root: url)) } }
        catch { return try JSONDecoder().decode(LibraryManifest.self, from: Data(contentsOf: cache.appendingPathComponent("manifest.json"))) }
    }
    func load(_ graph: GraphEntry, libraryID: String) async throws -> (ReaderSnapshot, Bool) {
        let local = cache.appendingPathComponent(libraryID + "-" + graph.id + ".json")
        do {
            guard let root else { throw ReaderError.unavailable("Reconnect your library.") }
            let snapshot = try await CloudRead.retry { try LibraryDecoder.snapshot(FolderReader(root: root), graph: graph) }
            // Never replace a complete offline snapshot with partially downloaded metadata.
            if snapshot.warnings.isEmpty { try JSONEncoder().encode(snapshot).write(to: local, options: .atomic) }
            else if FileManager.default.fileExists(atPath: local.path) { return (try JSONDecoder().decode(ReaderSnapshot.self, from: Data(contentsOf: local)), true) }
            return (snapshot, false)
        } catch {
            if let data = try? Data(contentsOf: local), let snapshot = try? JSONDecoder().decode(ReaderSnapshot.self, from: data) { return (snapshot, true) }
            throw error
        }
    }
    func discussions(_ topic: Topic, graph: GraphEntry, libraryID: String) async throws -> [SavedThread] {
        let local = cache.appendingPathComponent(libraryID + "-" + graph.id + "-discussions.json")
        do {
            guard let root else { throw ReaderError.unavailable("Reconnect your library.") }
            let data = try await CloudRead.retry { try FolderReader(root: root).read(graph.relativeDirectory + "/Discussions/discussions.json") }
            let threads = try SavedDiscussions.decode(data, topic: topic)
            try data.write(to: local, options: .atomic)
            return threads
        } catch {
            if error is CancellationError { throw error }
            if let data = try? Data(contentsOf: local) { return try SavedDiscussions.decode(data, topic: topic) }
            throw error
        }
    }
    func planning(graph: GraphEntry, libraryID: String) async throws -> (SavedPlanning, Bool) {
        let local = cache.appendingPathComponent(libraryID + "-" + graph.id + "-planning.json")
        do {
            guard let root else { throw ReaderError.unavailable("Reconnect your library.") }
            let data = try await CloudRead.retry { try FolderReader(root: root).read(graph.relativeDirectory + "/Planning/planning.json") }
            let value = try SavedPlanning.decode(data)
            try JSONEncoder().encode(value).write(to: local, options: .atomic)
            return (value, false)
        } catch {
            if error is CancellationError { throw error }
            if let data = try? Data(contentsOf: local), let saved = try? SavedPlanning.decode(data) { return (saved, true) }
            throw error
        }
    }
    func file(_ file: ArtifactFile, graph: GraphEntry, libraryID: String) async throws -> URL {
        guard UUID(uuidString: file.key) != nil else { throw ReaderError.invalid("Invalid artifact file identity.") }
        let suffix = (file.filename as NSString?)?.pathExtension ?? ""
        let safeSuffix = suffix.range(of: "^[A-Za-z0-9]{1,10}$", options: .regularExpression) != nil ? "." + suffix : ""
        let target = cache.appendingPathComponent(libraryID + "-" + graph.id + "-" + file.key + safeSuffix)
        if FileManager.default.fileExists(atPath: target.path) { return target }
        guard let root else { throw ReaderError.unavailable("Connect to download this file.") }
        let bytes = try await CloudRead.retry { try FolderReader(root: root).read(graph.relativeDirectory + "/Artifacts/objects/" + file.key) }
        try bytes.write(to: target, options: .atomic); return target
    }
}

@MainActor final class ReaderModel: ObservableObject {
    @Published var navigationIdentity = UUID()
    @Published var selectedGraph: GraphEntry?
    @Published var manifest: LibraryManifest?
    @Published var snapshot: ReaderSnapshot?
    @Published var busy = false
    @Published var message: String?
    @Published var cached = false
    let repository = ReaderRepository()
    private var selection = ReaderSelection()
    func open(_ url: URL? = nil) async {
        busy = true; message = nil; navigationIdentity = UUID(); snapshot = nil
        do {
            let value = try await url.asyncManifest(repository: repository)
            manifest = value
            let saved = UserDefaults.standard.string(forKey: "selectedGraph-" + value.libraryId)
            await select(value.graphs.first(where: { $0.id == saved }) ?? value.graphs.first(where: { $0.id == value.defaultGraphId })!)
        } catch { message = error.localizedDescription }
        busy = false
    }
    func select(_ graph: GraphEntry) async {
        guard let manifest else { return }; let request = selection.begin(library: manifest.libraryId, graph: graph.id)
        navigationIdentity = selection.identity
        busy = true; message = nil
        if selectedGraph?.id != graph.id { snapshot = nil; cached = false }; selectedGraph = graph
        do {
            let (value, offline) = try await repository.load(graph, libraryID: manifest.libraryId)
            guard selection.accepts(request) else { return }; snapshot = value; cached = offline
            message = value.warnings.isEmpty ? nil : value.warnings.joined(separator: "\n")
            UserDefaults.standard.set(graph.id, forKey: "selectedGraph-" + manifest.libraryId)
        } catch { if selection.accepts(request) { message = error.localizedDescription } }
        if selection.accepts(request) { busy = false }
    }
    func refresh() async { if let graph = selectedGraph { await select(graph) } else { await open() } }
    func discussions(_ topic: Topic) async throws -> [SavedThread] {
        guard let graph = snapshot?.graph, let libraryID = manifest?.libraryId else { throw ReaderError.unavailable("Open a graph first.") }
        return try await repository.discussions(topic, graph: graph, libraryID: libraryID)
    }
    func file(_ file: ArtifactFile) async throws -> URL {
        guard let graph = snapshot?.graph, let libraryID = manifest?.libraryId else { throw ReaderError.unavailable("Open a graph first.") }
        return try await repository.file(file, graph: graph, libraryID: libraryID)
    }
}
private extension Optional where Wrapped == URL {
    func asyncManifest(repository: ReaderRepository) async throws -> LibraryManifest {
        if let url = self { return try await repository.connect(url) }
        return try await repository.restore()
    }
}
