import XCTest
@testable import AtlasReaderCore

final class LibraryTests: XCTestCase {
    struct MemoryReader: LibraryReading {
        var files: [String: Data]
        func read(_ path: String) throws -> Data { guard let data = files[path] else { throw ReaderError.unavailable("Missing file") }; return data }
    }
    let graphID = "11111111-1111-4111-8111-111111111111"
    func reader() -> MemoryReader {
        let manifest = """
        {"schema":1,"libraryId":"22222222-2222-4222-8222-222222222222","defaultGraphId":"\(graphID)","graphs":[{"id":"\(graphID)","name":"AI","directory":"Graphs/AI--1111"}]}
        """
        let graph = #"{"nodes":[{"id":"root","title":"AI"},{"id":"gpu","title":"GPU","parent":"root"},{"id":"old","title":"Old","parent":"root","archivedAt":"2026"},{"id":"hidden","title":"Hidden","parent":"old"}]}"#
        let artifact = #"{"id":"33333333-3333-4333-8333-333333333333","title":"GPU paper","nodeIds":["root","gpu"],"mimeType":"text/plain","filename":"paper.txt","createdAt":"2026-01-01","source":{"type":"text"}}"#
        return MemoryReader(files:["atlas.json":Data(manifest.utf8),"Graphs/AI--1111/graph.json":Data(graph.utf8),"Graphs/AI--1111/Artifacts/index.json":Data("{\"schema\":1,\"artifacts\":{\"a\":\(artifact)}}".utf8),"Graphs/AI--1111/Understanding/understanding.json":Data(#"{"schema":1,"documents":{"gpu":{"revisions":[{"id":"r","markdown":"Approved knowledge"}],"proposal":{"markdown":"Unapproved"}}}}"#.utf8)])
    }
    func testReadContractAndHierarchy() throws {
        let r = reader(), manifest = try LibraryDecoder.manifest(r), before = r.files
        let snapshot = try LibraryDecoder.snapshot(r, graph: manifest.graphs[0])
        XCTAssertEqual(snapshot.activeTopics.map(\.id),["root","gpu"])
        XCTAssertEqual(snapshot.artifacts(for:"root",descendants:true).count,1)
        XCTAssertEqual(snapshot.path("gpu"),"AI › GPU")
        XCTAssertEqual(snapshot.understandings["gpu"]?.revisions.last?.markdown,"Approved knowledge")
        XCTAssertEqual(r.files,before)
        let cached = try JSONDecoder().decode(ReaderSnapshot.self,from:JSONEncoder().encode(snapshot))
        XCTAssertEqual(cached.artifacts.first?.title,"GPU paper")
    }
    func testPartialFilesDoNotInventData() throws {
        var r = reader(); let manifest = try LibraryDecoder.manifest(r)
        r.files.removeValue(forKey:"Graphs/AI--1111/Artifacts/index.json")
        let snapshot = try LibraryDecoder.snapshot(r,graph:manifest.graphs[0])
        XCTAssertEqual(snapshot.activeTopics.count,2); XCTAssertTrue(snapshot.artifacts.isEmpty); XCTAssertEqual(snapshot.warnings.count,1)
    }
    func testUnsupportedSchemaAndTraversalRejected() throws {
        var r = reader(); r.files["atlas.json"] = Data(String(data:r.files["atlas.json"]!,encoding:.utf8)!.replacingOccurrences(of:"\"schema\":1",with:"\"schema\":99").utf8)
        XCTAssertThrowsError(try LibraryDecoder.manifest(r))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true); defer {try? FileManager.default.removeItem(at:dir)}
        let folder = FolderReader(root:dir)
        for path in ["../private", "/etc/passwd", "Graphs/../private", "a//b"] { XCTAssertThrowsError(try folder.resolved(path)) }
        try FileManager.default.createSymbolicLink(at:dir.appendingPathComponent("outside"),withDestinationURL:URL(fileURLWithPath:"/etc"))
        XCTAssertThrowsError(try folder.resolved("outside/passwd"))
    }
    func testPendingTrashAndJournalsStayOutOfArtifactList() throws {
        var r=reader();let manifest=try LibraryDecoder.manifest(r)
        var index=try JSONSerialization.jsonObject(with:r.files["Graphs/AI--1111/Artifacts/index.json"]!) as! [String:Any]
        let original=(index["artifacts"] as! [String:[String:Any]])["a"]!;var values=[String:[String:Any]]()
        for name in ["kept","pending","trash","journal"] { var item=original;item["id"]=name;if name=="pending" {item["inboxState"]="pending"};if name=="trash"{item["deletedAt"]="2026"};if name=="journal"{item["source"]=["note":true]};values[name]=item }
        index["artifacts"]=values;r.files["Graphs/AI--1111/Artifacts/index.json"]=try JSONSerialization.data(withJSONObject:index)
        let snapshot=try LibraryDecoder.snapshot(r,graph:manifest.graphs[0]);XCTAssertEqual(snapshot.visibleArtifacts.map(\.id),["kept"])
    }
}

final class ReaderPresentationTests: XCTestCase {
    func testDatesHideISOTimeAndPreservePrecision() {
        let locale = Locale(identifier: "en_US")
        XCTAssertEqual(ReaderDate.display("2026-03-12", locale: locale), "Mar 12, 2026")
        XCTAssertEqual(ReaderDate.display("2026-03", locale: locale), "March 2026")
        XCTAssertEqual(ReaderDate.display("2026", locale: locale), "2026")
        XCTAssertFalse(ReaderDate.display("2026-11-25T18:31:43.000Z", locale: locale).contains("T18"))
        XCTAssertEqual(ReaderDate.display("garbage", locale: locale), "Date unknown")
    }
    func testCloudDownloadRetriesUntilReady() async throws {
        var count = 0
        let value = try await CloudRead.retry({
            count += 1
            if count < 3 { throw ReaderError.downloading("Pending") }
            return "ready"
        }, attempts: 3, pause: {})
        XCTAssertEqual(value, "ready"); XCTAssertEqual(count, 3)
    }
    func testCloudDownloadBoundAndPermanentError() async {
        var count = 0
        do {
            _ = try await CloudRead.retry({ () -> String in count += 1; throw ReaderError.downloading("Pending") }, attempts: 2, pause: {})
            XCTFail("Must stop")
        } catch { XCTAssertEqual(count, 2) }
        count = 0
        do {
            _ = try await CloudRead.retry({ () -> String in count += 1; throw ReaderError.invalid("Invalid") }, attempts: 5, pause: {})
            XCTFail("Must fail")
        } catch { XCTAssertEqual(count, 1) }
    }
}

final class ReaderSelectionTests: XCTestCase {
    func testSwitchRejectsPreviousGraphAndResetsNavigation() {
        var selection = ReaderSelection()
        let first = selection.begin(library: "library", graph: "AI")
        let identity = selection.identity
        let second = selection.begin(library: "library", graph: "Life")
        XCTAssertFalse(selection.accepts(first)); XCTAssertTrue(selection.accepts(second))
        XCTAssertNotEqual(identity, selection.identity)
        let lifeIdentity = selection.identity
        _ = selection.begin(library: "library", graph: "Life")
        XCTAssertEqual(lifeIdentity, selection.identity)
        _ = selection.begin(library: "another-library", graph: "Life")
        XCTAssertNotEqual(lifeIdentity, selection.identity)
    }
}

final class SavedDiscussionTests: XCTestCase {
    func testOwnerFilteringAndReadableMessages() throws {
        let topic = try JSONDecoder().decode(Topic.self, from: Data(#"{"id":"cuda","uuid":"cuda-uuid","title":"CUDA"}"#.utf8))
        let base: [String: Any] = ["id":"one", "owner":["type":"node","id":"cuda"],"title":"CUDA discussion","messages":[["id":"m1","role":"user","text":"Question"],["id":"m2","role":"tool","text":"private tool payload"],["id":"m3","role":"assistant","text":"Answer"]]]
        var artifact = base; artifact["id"] = "two"; artifact["owner"] = ["type":"artifact","id":"cuda"]
        var archived = base; archived["id"] = "three"; archived["archivedAt"] = "2026"
        var uuid = base; uuid["id"] = "four"; uuid["owner"] = ["type":"node","id":"cuda-uuid"]
        let data = try JSONSerialization.data(withJSONObject: ["schema":1,"threads":["one":base,"two":artifact,"three":archived,"four":uuid]])
        let result = try SavedDiscussions.decode(data, topic: topic)
        XCTAssertEqual(Set(result.map(\.id)), ["one","four"])
        XCTAssertEqual(result[0].readableMessages.map(\.text), ["Question","Answer"])
    }
}
