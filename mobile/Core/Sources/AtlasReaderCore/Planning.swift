import Foundation

public struct PlanningSource: Codable, Sendable {
    public let type: String
    public let id: String?
    public let graphId: String?
    public let title: String?
    public let url: String?
}
public struct PlanningContext: Codable, Identifiable, Sendable {
    public let id: String
    public let at: String
    public let text: String
    public let sources: [PlanningSource]
}
public struct PlanningItem: Codable, Identifiable, Sendable {
    public let id: String
    public let kind: String
    public let title: String
    public let summary: String
    public let situation: String
    public let status: String
    public let section: String
    public let parentId: String?
    public let order: Double
    public let createdAt: String
    public let updatedAt: String
    public let closedAt: String?
    public let lastReference: String?
    public let timeline: [PlanningContext]
}
public struct SavedPlanning: Codable, Sendable {
    public let schema: Int
    public let items: [PlanningItem]
    public static func decode(_ data: Data) throws -> SavedPlanning {
        let value = try JSONDecoder().decode(SavedPlanning.self, from: data)
        guard value.schema == 1, value.items.count <= 5000,
              Set(value.items.map(\.id)).count == value.items.count,
              value.items.allSatisfy({ UUID(uuidString: $0.id) != nil && ["task", "priority"].contains($0.kind) && ["active", "completed", "abandoned", "deleted"].contains($0.status) && ["A", "B", "C", "D"].contains($0.section) && $0.order.isFinite }) else { throw ReaderError.invalid("Unsupported Planning data.") }
        return SavedPlanning(schema: value.schema, items: value.items.filter { $0.status != "deleted" })
    }
    public var priorities: [PlanningItem] { items.filter { $0.kind == "priority" && $0.status == "active" }.sorted { $0.order < $1.order } }
    public var references: [String: String] {
        var result = [String: String]()
        for (index, item) in priorities.enumerated() { result[item.id] = "P\(index + 1)" }
        for section in ["A", "B", "C", "D"] {
            for (index, item) in tasks(section: section).enumerated() { result[item.id] = "\(section)\(index + 1)" }
        }
        return result
    }
    public func reference(_ item: PlanningItem) -> String { references[item.id] ?? item.lastReference ?? "" }
    public func tasks(section: String, query: String = "") -> [PlanningItem] {
        items.filter { $0.kind == "task" && $0.status == "active" && $0.section == section && (query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) || $0.summary.localizedCaseInsensitiveContains(query)) }.sorted { $0.order < $1.order }
    }
    public func archived(query: String = "", kind: String = "", status: String = "") -> [PlanningItem] {
        items.filter { ["completed", "abandoned"].contains($0.status) && (kind.isEmpty || $0.kind == kind) && (status.isEmpty || $0.status == status) && (query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) || $0.summary.localizedCaseInsensitiveContains(query)) }.sorted { ($0.closedAt ?? $0.updatedAt) > ($1.closedAt ?? $1.updatedAt) }
    }
}
public enum PlanningRecency {
    public static func date(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: text) ?? ISO8601DateFormatter().date(from: text)
    }
    public static func bars(_ updatedAt: String, now: Date = Date()) -> Int {
        guard let at = date(updatedAt) else { return 0 }
        let days = max(0, now.timeIntervalSince(at)) / 86400
        return days < 1 ? 4 : days < 7 ? 3 : days < 30 ? 2 : 1
    }
}
