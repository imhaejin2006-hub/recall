import UIKit
import UniformTypeIdentifiers

/// 카카오톡 → 대화 내보내기 → 공유 → "Recall" 을 눌렀을 때 뜨는 화면.
/// 받은 파일(.txt/.csv/.zip 등)이나 텍스트를 Recall 앱에 넘기고 앱을 연다.
/// 파일은 기기 안에서만 오가며, 앱이 가져오기를 마치면 지운다.
@objc(ShareViewController)
final class ShareViewController: UIViewController {
    private static let appGroup = "group.dev.recall.ios.k7q2" // 앱의 Inbox.swift 와 같아야 함
    private static let maxBytes = 100 * 1024 * 1024

    private let label = UILabel()
    private let spinner = UIActivityIndicatorView(style: .large)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        label.text = "Recall로 보내는 중…"
        label.font = .preferredFont(forTextStyle: .headline)
        label.numberOfLines = 0
        label.textAlignment = .center
        let stack = UIStackView(arrangedSubviews: [spinner, label])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
        ])
        spinner.startAnimating()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        Task { await run() }
    }

    private func run() async {
        let files = await collectFiles()
        guard !files.isEmpty else {
            finish(message: "보낼 대화 파일을 찾지 못했어요.\n카카오톡 대화방 → 설정 → 대화 내용 내보내기 → 텍스트만 보내기로 다시 해 주세요.", delay: 3)
            return
        }
        guard save(files) else {
            finish(message: "Recall에 넘기지 못했어요. Recall 앱을 한 번 연 뒤 다시 해 주세요.", delay: 2.5)
            return
        }

        if openRecallApp() {
            finish(message: nil, delay: 0.3)
        } else {
            finish(message: "Recall에 넣어 뒀어요.\nRecall 앱을 열면 바로 가져와요.", delay: 2.5)
        }
    }

    private struct SharedFile { let name: String; let data: Data }

    /// 앱과 함께 쓰는 App Group 폴더의 받은편지함에 넣는다 (이름 파일을 먼저, 내용은 나중에)
    private func save(_ files: [SharedFile]) -> Bool {
        guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup) else { return false }
        let dir = base.appendingPathComponent("RecallInbox", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            for f in files {
                let id = UUID().uuidString
                try Data(f.name.replacingOccurrences(of: "/", with: "_").utf8).write(to: dir.appendingPathComponent(id + ".name"))
                try f.data.write(to: dir.appendingPathComponent(id), options: .atomic)
            }
            return true
        } catch {
            return false
        }
    }

    private func collectFiles() async -> [SharedFile] {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        var out: [SharedFile] = []
        for item in items {
            for provider in item.attachments ?? [] {
                if let f = await loadFile(provider) { out.append(f) }
            }
        }
        return out
    }

    private func loadFile(_ p: NSItemProvider) async -> SharedFile? {
        // 1) 파일 (카카오톡 내보내기는 보통 .txt 또는 .zip 파일)
        if p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier),
           let url = try? await p.loadItem(forTypeIdentifier: UTType.fileURL.identifier) as? URL,
           let f = read(url) {
            return f
        }
        for type in [UTType.commaSeparatedText, .plainText, .zip, .json, .html, .data] where p.hasItemConformingToTypeIdentifier(type.identifier) {
            if let f = await loadRepresentation(p, type: type) { return f }
        }
        // 2) 글 자체로 공유된 경우
        if p.hasItemConformingToTypeIdentifier(UTType.text.identifier),
           let any = try? await p.loadItem(forTypeIdentifier: UTType.text.identifier) {
            if let s = any as? String { return SharedFile(name: "카카오톡 대화.txt", data: Data(s.utf8)) }
            if let d = any as? Data { return SharedFile(name: "카카오톡 대화.txt", data: d) }
            if let u = any as? URL { return read(u) }
        }
        return nil
    }

    private func loadRepresentation(_ p: NSItemProvider, type: UTType) async -> SharedFile? {
        let suggestedName = p.suggestedName
        return await withCheckedContinuation { cont in
            p.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                // 임시 파일은 이 블록 안에서만 유효하므로 바로 읽는다
                guard let url, var f = self.read(url) else { cont.resume(returning: nil); return }
                if let suggested = suggestedName, !suggested.isEmpty {
                    let ext = url.pathExtension
                    f = SharedFile(name: suggested.hasSuffix(".\(ext)") || ext.isEmpty ? suggested : "\(suggested).\(ext)", data: f.data)
                }
                cont.resume(returning: f)
            }
        }
    }

    private func read(_ url: URL) -> SharedFile? {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url), !data.isEmpty, data.count <= Self.maxBytes else { return nil }
        return SharedFile(name: url.lastPathComponent, data: data)
    }

    /// 공유 확장에서 본 앱을 여는 공식 API가 없어, 응답자 체인의 UIApplication 을 찾아 연다.
    /// 실패하면 사용자가 직접 Recall 앱을 열면 된다(받은편지함에 남아 있음).
    private func openRecallApp() -> Bool {
        guard let url = URL(string: "recall://import") else { return false }
        var responder: UIResponder? = self
        while let r = responder {
            if let app = r as? UIApplication {
                let sel = NSSelectorFromString("openURL:options:completionHandler:")
                guard app.responds(to: sel) else { return false }
                typealias OpenFn = @convention(c) (AnyObject, Selector, URL, NSDictionary, Any?) -> Void
                let fn = unsafeBitCast(app.method(for: sel), to: OpenFn.self)
                fn(app, sel, url, NSDictionary(), nil)
                return true
            }
            responder = r.next
        }
        return false
    }

    private func finish(message: String?, delay: Double) {
        Task { @MainActor in
            if let message {
                spinner.stopAnimating()
                label.text = message
            }
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            extensionContext?.completeRequest(returningItems: nil)
        }
    }
}
