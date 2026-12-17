import SwiftUI
import WebKit

@main
struct RecallApp: App {
    @Environment(\.scenePhase) private var phase
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            WebContainer(model: model)
                .ignoresSafeArea(.container, edges: .bottom)
                .onOpenURL { _ in model.checkInbox() } // recall://import (공유 확장이 앱을 열 때)
        }
        .onChange(of: phase) { _, newPhase in
            if newPhase == .active { model.becameActive() }
        }
    }
}

@MainActor
final class AppModel: ObservableObject {
    let inbox = Inbox()
    let server: LocalServer
    weak var webView: WKWebView?
    private var loaded = false

    init() {
        let site = Bundle.main.resourceURL!.appendingPathComponent("site", isDirectory: true)
        server = LocalServer(siteRoot: site, inbox: inbox)
        server.onReady = { [weak self] in MainActor.assumeIsolated { self?.loadIfNeeded() } }
        server.start()
    }

    func attach(_ webView: WKWebView) {
        self.webView = webView
        loadIfNeeded()
    }

    private func loadIfNeeded() {
        guard !loaded, server.isRunning, let webView else { return }
        loaded = true
        // 받은편지함에 파일이 있으면 검색 화면으로 바로 (웹앱이 가져온 뒤 검색 화면으로 이동)
        webView.load(URLRequest(url: LocalServer.baseURL.appendingPathComponent("search/")))
    }

    func becameActive() {
        server.start() // 백그라운드에서 닫혔으면 다시 연다
        checkInbox()
    }

    /// 공유 확장이 넘긴 파일을 받아 웹앱에 알린다
    func checkInbox() {
        if !inbox.isEmpty {
            webView?.evaluateJavaScript("window.dispatchEvent(new Event('recall-inbox'))")
        }
    }
}
