import SwiftUI
import PDFKit
import WebKit

struct ArtifactReader: View {
    @EnvironmentObject var model: ReaderModel
    let artifact: Artifact
    @State private var file: ArtifactFile?
    @State private var localURL: URL?
    @State private var error: String?
    @State private var loading = false
    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Button("Summary") { file = nil }.buttonStyle(ReaderPillStyle(selected: file == nil))
                    ForEach(artifact.files.filter { $0.mimeType != "application/json" }) { item in
                        Button { file = item } label: { Label(item.filename ?? "Saved file", systemImage: item.mimeType == "application/pdf" ? "doc.richtext" : "doc") }.buttonStyle(ReaderPillStyle(selected: file == item))
                    }
                }.padding(.horizontal).padding(.vertical, 8)
            }.fixedSize(horizontal: false, vertical: true)
            if loading { ProgressView("Downloading or opening file…").frame(maxHeight: .infinity) }
            else if let error { ContentUnavailableView { Label("File unavailable", systemImage: "icloud.and.arrow.down") } description: { Text(error) } actions: { Button("Retry download") { Task { await load() } } } }
            else if let localURL, let file {
                if file.mimeType == "application/pdf" { PDFReader(url: localURL) }
                else if file.mimeType?.hasPrefix("image/") == true { ScrollView([.vertical, .horizontal]) { if let image = UIImage(contentsOfFile: localURL.path) { Image(uiImage: image).resizable().scaledToFit().frame(maxWidth: 1000) } } }
                else if file.mimeType?.hasPrefix("text/") == true { LocalTextReader(url: localURL, isHTML: file.mimeType == "text/html") }
                else { ContentUnavailableView("Preview unavailable", systemImage: "doc", description: Text("This file type is saved but does not have a mobile reader yet.")) }
            } else { ScrollView { VStack(alignment: .leading, spacing: 18) { Text(artifact.title).font(.title.bold()); if let summary = artifact.summary { Text(summary).textSelection(.enabled) } else { Text("No summary saved. Choose a source file above.").foregroundStyle(.secondary) }; if let date = artifact.eventDate { Text(ReaderDate.display(date.value) + (date.estimated == true ? " · Estimated" : "")).font(.footnote).foregroundStyle(.secondary) }; if let source = artifact.source.originalUrl, let url = URL(string: source), ["https", "http"].contains(url.scheme) { Link("Open original website", destination: url) } }.padding(20).frame(maxWidth: 760, alignment: .leading) } }
        }.navigationTitle(artifact.isJournal ? "Journal" : "Artifact").navigationBarTitleDisplayMode(.inline)
        .task(id: file) { await load() }
        .task { if artifact.isJournal { file = artifact.files.first } }
    }
    func load() async {
        localURL = nil; error = nil; loading = false; guard let requested = file else { return }; loading = true
        do { let url = try await model.file(requested); if file == requested { localURL = url } }
        catch { if file == requested { self.error = "Connect to download this file, then retry. " + error.localizedDescription } }
        if file == requested { loading = false }
    }
}
struct PDFReader: UIViewRepresentable {
    let url: URL
    func makeUIView(context: Context) -> PDFView { let view = PDFView(); view.autoScales = true; view.displayMode = .singlePageContinuous; view.displayDirection = .vertical; return view }
    func updateUIView(_ view: PDFView, context: Context) { if view.document?.documentURL != url { view.document = PDFDocument(url: url) } }
}
struct LocalTextReader: View {
    let url: URL
    let isHTML: Bool
    @State private var text = ""
    var body: some View { MarkdownView(markdown: text).task(id: url) {
        let result = await Task.detached { (try? String(contentsOf: url, encoding: .utf8)) ?? "This saved file could not be decoded as text." }.value
        // Saved HTML is displayed as inert source text until a safe article renderer is available.
        text = isHTML ? "Saved HTML source. Prefer the reading PDF when available.\n\n```html-source\n" + result + "\n```" : result
    } }
}
struct MarkdownView: UIViewRepresentable {
    let markdown: String
    func makeCoordinator() -> WebCoordinator { WebCoordinator() }
    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView(); web.navigationDelegate = context.coordinator; web.isOpaque = false; web.backgroundColor = .clear
        web.loadFileURL(Bundle.main.url(forResource: "reader", withExtension: "html", subdirectory: "Web")!, allowingReadAccessTo: Bundle.main.url(forResource: "Web", withExtension: nil)!)
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) { context.coordinator.value = markdown; context.coordinator.deliver(web) }
}
final class WebCoordinator: NSObject, WKNavigationDelegate {
    var value = ""; var ready = false
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { ready = true; deliver(webView) }
    func deliver(_ web: WKWebView) { guard ready, let data = try? JSONEncoder().encode(value), let json = String(data: data, encoding: .utf8) else { return }; web.evaluateJavaScript("window.renderDocument(\(json))") }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.navigationType == .linkActivated { decisionHandler(.cancel); if let url = navigationAction.request.url, ["https", "http"].contains(url.scheme) { UIApplication.shared.open(url) }; return }; decisionHandler(.allow)
    }
}
struct TileView: UIViewRepresentable {
    let payload: Data
    let select: (String) -> Void
    func makeCoordinator() -> TileCoordinator { TileCoordinator(select: select) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration(); config.userContentController.add(context.coordinator, name: "selectTopic")
        let web = WKWebView(frame: .zero, configuration: config); web.navigationDelegate = context.coordinator; web.scrollView.isScrollEnabled = false
        web.loadFileURL(Bundle.main.url(forResource: "tiles", withExtension: "html", subdirectory: "Web")!, allowingReadAccessTo: Bundle.main.url(forResource: "Web", withExtension: nil)!)
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) { context.coordinator.select = select; context.coordinator.payload = payload; context.coordinator.deliver(web) }
}
final class TileCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    var select: (String) -> Void; var payload = Data(); var lastPayload = Data(); var ready = false
    init(select: @escaping (String) -> Void) { self.select = select }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { ready = true; deliver(webView) }
    func deliver(_ web: WKWebView) { guard ready, payload != lastPayload, let json = String(data: payload, encoding: .utf8) else { return }; lastPayload = payload; web.evaluateJavaScript("window.loadAtlas(\(json))") }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) { if let id = message.body as? String { select(id) } }
}
