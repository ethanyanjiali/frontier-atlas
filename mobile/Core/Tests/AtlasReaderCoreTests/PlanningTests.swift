import XCTest
@testable import AtlasReaderCore
final class PlanningTests: XCTestCase {
    let p = "11111111-1111-4111-8111-111111111111"
    let t = "22222222-2222-4222-8222-222222222222"
    func item(_ id: String, kind: String = "task", status: String = "active", order: Int = 0) -> [String: Any] {
        ["id": id, "kind": kind, "title": kind == "priority" ? "Write a paper" : "Read CUDA", "summary": "GPU research", "situation": "Collect sources", "status": status, "section": "C", "order": order, "createdAt": "2026-11-26T10:00:00.000Z", "updatedAt": "2026-11-26T10:00:00.000Z", "timeline": [["id": "event", "at": "2026-11-26T10:00:00Z", "text": "Created", "sources": []]], "rank": 0]
    }
    func data(_ items: [[String: Any]], schema: Int = 1) throws -> Data { try JSONSerialization.data(withJSONObject: ["schema": schema, "items": items, "messages": [["role": "tool", "text": "Private tool payload"]]]) }
    func testReferencesAndTaskSearchPreservePinnedPriorities() throws {
        var task = item(t); task["parentId"] = p
        let bytes = try data([task, item(p, kind: "priority")]), before = bytes
        let saved = try SavedPlanning.decode(bytes)
        XCTAssertEqual(saved.references[t], "C1"); XCTAssertEqual(saved.references[p], "P1")
        XCTAssertEqual(saved.tasks(section: "C", query: "CUDA").count, 1)
        XCTAssertTrue(saved.tasks(section: "C", query: "absent").isEmpty); XCTAssertEqual(saved.priorities.count, 1)
        XCTAssertEqual(saved.items.first?.parentId, p); XCTAssertEqual(bytes, before)
        let cache = try JSONEncoder().encode(saved); XCTAssertFalse(String(decoding: cache, as: UTF8.self).contains("Private tool payload"))
        XCTAssertEqual(try SavedPlanning.decode(cache).references[t], "C1")
    }
    func testArchivedAndDeletedNeverAppearAsActive() throws {
        var closed = item(t, status: "completed"); closed["lastReference"] = "C7"
        let saved = try SavedPlanning.decode(data([closed, item(p, kind: "priority", status: "deleted")]))
        XCTAssertTrue(saved.priorities.isEmpty); XCTAssertTrue(saved.tasks(section: "C").isEmpty)
        XCTAssertEqual(saved.items.count, 1); XCTAssertEqual(saved.archived().count, 1)
        XCTAssertEqual(saved.reference(saved.items[0]), "C7"); XCTAssertTrue(saved.archived(status: "abandoned").isEmpty)
    }
    func testInvalidAndUnsupportedSnapshotsFailWithoutInventingEmptyData() throws {
        XCTAssertThrowsError(try SavedPlanning.decode(data([item(t)], schema: 2)))
        XCTAssertThrowsError(try SavedPlanning.decode(data([item(t), item(t)])))
        XCTAssertThrowsError(try SavedPlanning.decode(data([item("../other-graph")])))
        XCTAssertThrowsError(try SavedPlanning.decode(Data("{\"schema\":1}".utf8)))
    }
    func testRecencyMatchesDesktopBoundariesAndClockSkew() {
        let now = Date(timeIntervalSince1970: 2000000000), formatter = ISO8601DateFormatter()
        for (days, bars) in [(0,4),(1,3),(6,3),(7,2),(29,2),(30,1),(90,1)] {
            XCTAssertEqual(PlanningRecency.bars(formatter.string(from: now.addingTimeInterval(-Double(days)*86400)), now: now), bars)
        }
        XCTAssertEqual(PlanningRecency.bars("missing", now: now), 0)
        XCTAssertEqual(PlanningRecency.bars(formatter.string(from: now.addingTimeInterval(86400)), now: now), 4)
    }
}
