import Foundation

public enum ReaderError: Error, LocalizedError {
    case invalid(String), unavailable(String), downloading(String)
    public var errorDescription: String? { switch self { case .invalid(let s), .unavailable(let s), .downloading(let s): return s } }
}
public struct GraphEntry: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let directory: String?
    public var relativeDirectory: String { directory ?? "Graphs/\(id)" }
}
public struct LibraryManifest: Codable, Sendable {
    public let schema: Int
    public let libraryId: String
    public let defaultGraphId: String
    public let graphs: [GraphEntry]
    public func validate() throws {
        guard schema == 1, UUID(uuidString: libraryId) != nil, graphs.contains(where: { $0.id == defaultGraphId }), Set(graphs.map(\.id)).count == graphs.count else { throw ReaderError.invalid("Unsupported or incomplete Atlas library.") }
        var directories = Set<String>()
        for graph in graphs {
            guard UUID(uuidString: graph.id) != nil, !graph.name.isEmpty,
                graph.relativeDirectory.range(of: "^Graphs/[A-Za-z0-9][A-Za-z0-9._ -]{0,150}$", options: .regularExpression) != nil,
                directories.insert(graph.relativeDirectory.lowercased()).inserted else { throw ReaderError.invalid("Invalid graph directory.") }
        }
    }
}
public struct Topic: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let uuid: String?
    public let title: String
    public let parent: String?
    public let archivedAt: String?
}
public struct ArtifactFile: Codable, Identifiable, Hashable, Sendable {
    public let key: String
    public let filename: String?
    public let mimeType: String?
    public var id: String { key }
}
public struct ArtifactSource: Codable, Sendable {
    public let originalUrl: String?
    public let note: Bool?
    public let attachments: [ArtifactFile]?
}
public struct ArtifactPDF: Codable, Sendable { public let key: String?; public let status: String? }
public struct EventDate: Codable, Sendable { public let value: String; public let estimated: Bool? }
public struct Artifact: Codable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let nodeIds: [String]
    public let summary: String?
    public let mimeType: String
    public let filename: String
    public let contentKey: String?
    public let createdAt: String
    public let updatedAt: String?
    public let keptAt: String?
    public let deletedAt: String?
    public let inboxState: String?
    public let read: Bool?
    public let starred: Bool?
    public let source: ArtifactSource
    public let pdf: ArtifactPDF?
    public let eventDate: EventDate?
    public var isJournal: Bool { source.note == true }
    public var files: [ArtifactFile] {
        var result = [ArtifactFile(key: contentKey ?? id, filename: filename, mimeType: mimeType)]
        if let pdf, pdf.status == "ready", let key = pdf.key { result.insert(ArtifactFile(key: key, filename: "Reading copy.pdf", mimeType: "application/pdf"), at: 0) }
        result += source.attachments ?? []
        var seen = Set<String>(); return result.filter { seen.insert($0.key).inserted }
    }
}
public struct UnderstandingRevision: Codable, Identifiable, Sendable {
    public let id: String
    public let markdown: String
    public let createdAt: String?
}
public struct UnderstandingDocument: Codable, Sendable { public let revisions: [UnderstandingRevision] }
public struct ReaderSnapshot: Codable, Sendable {
    public let graph: GraphEntry
    public let topics: [Topic]
    public let artifacts: [Artifact]
    public let understandings: [String: UnderstandingDocument]
    public let tileJSON: Data
    public let refreshedAt: Date
    public let warnings: [String]
    public var activeTopics: [Topic] {
        let index = Dictionary(topics.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return topics.filter { topic in
            var current: Topic? = topic; var seen = Set<String>()
            while let value = current {
                if value.archivedAt != nil || !seen.insert(value.id).inserted { return false }
                current = value.parent.flatMap { index[$0] }
            }
            return true
        }
    }
    public var visibleArtifacts: [Artifact] { artifacts.filter { $0.deletedAt == nil && $0.inboxState != "pending" && !$0.isJournal } }
    public func descendants(_ id: String) -> Set<String> {
        let children = Dictionary(grouping: activeTopics, by: { $0.parent ?? "" }); var found: Set<String> = [id]; var queue = [id]
        while let next = queue.popLast() { for child in children[next] ?? [] where found.insert(child.id).inserted { queue.append(child.id) } }
        return found
    }
    public func artifacts(for id: String, descendants include: Bool) -> [Artifact] {
        let ids = include ? descendants(id) : [id]
        return visibleArtifacts.filter { !ids.isDisjoint(with: $0.nodeIds) }.sorted { ($0.eventDate?.value ?? "") > ($1.eventDate?.value ?? "") }
    }
    public func path(_ id: String) -> String {
        let index = Dictionary(activeTopics.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first }); var current = index[id]; var names = [String](); var seen = Set<String>()
        while let node = current, seen.insert(node.id).inserted { names.insert(node.title, at: 0); current = node.parent.flatMap { index[$0] } }
        return names.joined(separator: " › ")
    }
}

// The only shared-library interface is read. No create, update or delete capability exists.
public protocol LibraryReading: Sendable { func read(_ relativePath: String) throws -> Data }
public struct FolderReader: LibraryReading {
    public let root: URL
    public init(root: URL) { self.root = root }
    public func resolved(_ path: String) throws -> URL {
        guard !path.hasPrefix("/"), !path.split(separator: "/", omittingEmptySubsequences: false).contains(where: { $0 == ".." || $0 == "." || $0.isEmpty }) else { throw ReaderError.invalid("Invalid library path.") }
        let base = root.resolvingSymlinksInPath().standardizedFileURL
        let url = base.appendingPathComponent(path).resolvingSymlinksInPath().standardizedFileURL
        guard url.path.hasPrefix(base.path + "/") else { throw ReaderError.invalid("File is outside the selected library.") }
        return url
    }
    public func read(_ path: String) throws -> Data {
        let url = try resolved(path)
        #if os(iOS)
        if FileManager.default.isUbiquitousItem(at: url) {
            let values = try url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
            if values.ubiquitousItemDownloadingStatus == .notDownloaded {
                try FileManager.default.startDownloadingUbiquitousItem(at: url)
                throw ReaderError.downloading("Downloading from iCloud. Check your connection and retry if it remains unavailable.")
            }
        }
        var coordinationError: NSError?; var result: Result<Data, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { coordinated in result = Result { try Data(contentsOf: coordinated) } }
        if let coordinationError { throw coordinationError }
        guard let result else { throw ReaderError.unavailable("File is not available yet.") }
        return try result.get()
        #else
        return try Data(contentsOf: url)
        #endif
    }
}
public enum LibraryDecoder {
    public static func manifest(_ reader: any LibraryReading) throws -> LibraryManifest {
        let value = try JSONDecoder().decode(LibraryManifest.self, from: reader.read("atlas.json")); try value.validate(); return value
    }
    public static func snapshot(_ reader: any LibraryReading, graph: GraphEntry) throws -> ReaderSnapshot {
        let prefix = graph.relativeDirectory
        let graphData = try reader.read(prefix + "/graph.json")
        struct GraphData: Decodable { let nodes: [Topic] }
        struct ArtifactIndex: Decodable { let schema: Int; let artifacts: [String: Artifact] }
        struct UnderstandingIndex: Decodable { let schema: Int; let documents: [String: UnderstandingDocument] }
        let topics = try JSONDecoder().decode(GraphData.self, from: graphData).nodes
        guard Set(topics.map(\.id)).count == topics.count else { throw ReaderError.invalid("Duplicate topic identities.") }
        var warnings = [String](); var artifacts = [Artifact](); var understandings = [String: UnderstandingDocument]()
        do { let index = try JSONDecoder().decode(ArtifactIndex.self, from: reader.read(prefix + "/Artifacts/index.json")); guard index.schema == 1 else { throw ReaderError.invalid("Unsupported artifact schema.") }; artifacts = Array(index.artifacts.values) } catch ReaderError.downloading(let message) { throw ReaderError.downloading(message) } catch { warnings.append("Artifacts unavailable: \(error.localizedDescription)") }
        do { let index = try JSONDecoder().decode(UnderstandingIndex.self, from: reader.read(prefix + "/Understanding/understanding.json")); guard index.schema == 1 else { throw ReaderError.invalid("Unsupported Understanding schema.") }; understandings = index.documents } catch ReaderError.downloading(let message) { throw ReaderError.downloading(message) } catch { warnings.append("Understanding unavailable: \(error.localizedDescription)") }
        let graphObject = try JSONSerialization.jsonObject(with: graphData) as? [String: Any]
        var tilePayload: [String: Any] = ["nodes": graphObject?["nodes"] ?? []]
        if let data = try? reader.read(prefix + "/Layouts/tiles.json"), let layout = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let value = layout["value"] as? [String: Any] { tilePayload["cache"] = value["cache"]; tilePayload["camera"] = value["camera"] }
        return ReaderSnapshot(graph: graph, topics: topics, artifacts: artifacts, understandings: understandings, tileJSON: try JSONSerialization.data(withJSONObject: tilePayload), refreshedAt: Date(), warnings: warnings)
    }
}

public enum ReaderDate {
    public static func display(_ raw: String, locale: Locale = .current) -> String {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        var date = iso.date(from: raw)
        if date == nil { iso.formatOptions = [.withInternetDateTime]; date = iso.date(from: raw) }
        let format = DateFormatter(); format.locale = locale
        if date == nil {
            let parser = DateFormatter(); parser.locale = Locale(identifier: "en_US_POSIX"); parser.timeZone = TimeZone(secondsFromGMT: 0); parser.isLenient = false
            let pattern = raw.count == 4 ? "yyyy" : raw.count == 7 ? "yyyy-MM" : "yyyy-MM-dd"
            parser.dateFormat = pattern
            guard let parsed = parser.date(from: raw), parser.string(from: parsed) == raw else { return "Date unknown" }
            date = parsed; format.timeZone = TimeZone(secondsFromGMT: 0)
            format.setLocalizedDateFormatFromTemplate(raw.count == 4 ? "yyyy" : raw.count == 7 ? "MMMMyyyy" : "MMMdyyyy")
        } else { format.dateStyle = .medium; format.timeStyle = .none }
        return format.string(from: date!)
    }
}

public enum CloudRead {
    public static func retry<T>(_ operation: () throws -> T, attempts: Int = 20,
                                 pause: () async throws -> Void = { try await Task.sleep(nanoseconds: 750_000_000) }) async throws -> T {
        for attempt in 0..<max(1, attempts) {
            try Task.checkCancellation()
            do { return try operation() }
            catch ReaderError.downloading where attempt + 1 < attempts { try await pause() }
        }
        throw ReaderError.unavailable("Download did not complete. Please retry.")
    }
}

// One request ticket owns the displayed graph; late completions cannot replace it.
public struct ReaderSelection {
    public private(set) var identity = UUID()
    private var revision = 0
    private var key: String?
    public init() {}
    public mutating func begin(library: String, graph: String) -> Int {
        let next = library + ":" + graph
        if key != next { identity = UUID(); key = next }
        revision += 1
        return revision
    }
    public func accepts(_ ticket: Int) -> Bool { ticket == revision }
}

public struct SavedMessage: Codable, Identifiable, Sendable {
    public let id: String
    public let role: String
    public let text: String
}
public struct SavedThread: Codable, Identifiable, Sendable {
    public struct Owner: Codable, Sendable { public let type: String; public let id: String }
    public let id: String
    public let owner: Owner
    public let title: String
    public let messages: [SavedMessage]
    public let updatedAt: String?
    public let archivedAt: String?
    public var readableMessages: [SavedMessage] { messages.filter { $0.role == "user" || $0.role == "assistant" } }
}
public enum SavedDiscussions {
    public static func decode(_ data: Data, topic: Topic) throws -> [SavedThread] {
        struct Index: Decodable { let schema: Int; let threads: [String: SavedThread] }
        let index = try JSONDecoder().decode(Index.self, from: data)
        guard index.schema == 1 else { throw ReaderError.invalid("Unsupported discussions schema.") }
        let ids = Set([topic.id, topic.uuid].compactMap { $0 })
        return index.threads.values.filter { $0.owner.type == "node" && ids.contains($0.owner.id) && $0.archivedAt == nil }
            .sorted { ($0.updatedAt ?? "") > ($1.updatedAt ?? "") }
    }
}
