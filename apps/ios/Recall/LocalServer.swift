import Foundation
import Network

/// 앱 안에서만 열리는 아주 작은 HTTP 서버 (127.0.0.1, 이 기기 밖에서는 접속 불가).
/// - 앱에 넣어 둔 Recall 웹앱(site/)을 제공한다. 웹앱은 http://127.0.0.1 에서 돌아야
///   IndexedDB·Web Worker·모델 캐시가 정상 동작한다(파일 주소 file:// 로는 안 됨).
/// - 공유로 받은 대화 파일(받은편지함)을 웹앱에 넘겨주고, 가져온 뒤 지운다.
/// 포트를 고정하는 이유: 웹앱 데이터(IndexedDB)는 주소별로 저장되므로 주소가 바뀌면 데이터가 안 보인다.
final class LocalServer {
    static let port: UInt16 = 47821
    static let baseURL = URL(string: "http://127.0.0.1:\(port)/")!

    private let siteRoot: URL
    private let inbox: Inbox
    private let queue = DispatchQueue(label: "recall.localserver")
    private var listener: NWListener?
    var onReady: (() -> Void)?

    init(siteRoot: URL, inbox: Inbox) {
        self.siteRoot = siteRoot.standardizedFileURL
        self.inbox = inbox
    }

    var isRunning: Bool { listener?.state == .ready }

    func start() {
        if let l = listener, l.state == .ready || l.state == .setup { return }
        listener?.cancel()
        do {
            let params = NWParameters.tcp
            params.allowLocalEndpointReuse = true
            params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: Self.port)!)
            let l = try NWListener(using: params)
            l.newConnectionHandler = { [weak self] conn in self?.accept(conn) }
            l.stateUpdateHandler = { [weak self] state in
                switch state {
                case .ready:
                    DispatchQueue.main.async { self?.onReady?() }
                case .failed:
                    // 앱이 오래 백그라운드에 있으면 소켓이 회수될 수 있다 → 다시 연다
                    self?.queue.asyncAfter(deadline: .now() + 0.5) { self?.listener = nil; self?.start() }
                default:
                    break
                }
            }
            listener = l
            l.start(queue: queue)
        } catch {
            NSLog("Recall LocalServer start failed: \(error)")
        }
    }

    // MARK: - 연결 처리

    private func accept(_ conn: NWConnection) {
        conn.start(queue: queue)
        receive(conn, buffer: Data())
    }

    private func receive(_ conn: NWConnection, buffer: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, isComplete, error in
            guard let self else { conn.cancel(); return }
            var buf = buffer
            if let data { buf.append(data) }
            if let req = Request.parse(buf) {
                self.respond(conn, to: req)
            } else if isComplete || error != nil || buf.count > 64 << 20 {
                conn.cancel()
            } else {
                self.receive(conn, buffer: buf)
            }
        }
    }

    private func respond(_ conn: NWConnection, to req: Request) {
        let res = route(req)
        var head = "HTTP/1.1 \(res.status) \(res.status == 200 ? "OK" : res.status == 404 ? "Not Found" : "Error")\r\n"
        head += "Content-Type: \(res.type)\r\n"
        head += "Content-Length: \(res.body.count)\r\n"
        head += "Cache-Control: no-cache\r\n"
        head += "Connection: close\r\n\r\n"
        var out = Data(head.utf8)
        out.append(res.body)
        conn.send(content: out, completion: .contentProcessed { _ in conn.cancel() })
    }

    private struct Response { var status: Int; var type: String; var body: Data }

    private func route(_ req: Request) -> Response {
        let path = req.path
        // 받은편지함 (공유로 받은 대화 파일)
        if path == "/__inbox/index.json" {
            let list = inbox.list().map { ["id": $0.id, "name": $0.name] }
            let body = (try? JSONSerialization.data(withJSONObject: list)) ?? Data("[]".utf8)
            return Response(status: 200, type: "application/json", body: body)
        }
        if path.hasPrefix("/__inbox/files/") {
            let id = String(path.dropFirst("/__inbox/files/".count))
            if let data = inbox.read(id: id) { return Response(status: 200, type: "application/octet-stream", body: data) }
            return Response(status: 404, type: "text/plain", body: Data("not found".utf8))
        }
        if path == "/__inbox/clear", req.method == "POST" {
            let ids = (try? JSONSerialization.jsonObject(with: req.body)) as? [String] ?? []
            inbox.remove(ids: ids)
            return Response(status: 200, type: "application/json", body: Data("{\"ok\":true}".utf8))
        }
        return serveStatic(path)
    }

    private func serveStatic(_ rawPath: String) -> Response {
        var rel = rawPath
        if rel.hasSuffix("/") { rel += "index.html" }
        var url = siteRoot.appendingPathComponent(String(rel.drop(while: { $0 == "/" }))).standardizedFileURL
        // 폴더 밖으로 나가는 경로(../) 차단
        guard url.path.hasPrefix(siteRoot.path) else { return notFound() }
        var isDir: ObjCBool = false
        if FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir), isDir.boolValue {
            url.appendPathComponent("index.html")
        } else if !FileManager.default.fileExists(atPath: url.path), url.pathExtension.isEmpty {
            let html = url.appendingPathExtension("html")
            if FileManager.default.fileExists(atPath: html.path) { url = html }
        }
        guard let data = try? Data(contentsOf: url) else { return notFound() }
        return Response(status: 200, type: Self.mime(url.pathExtension), body: data)
    }

    private func notFound() -> Response {
        let body = (try? Data(contentsOf: siteRoot.appendingPathComponent("404.html"))) ?? Data("Not Found".utf8)
        return Response(status: 404, type: "text/html; charset=utf-8", body: body)
    }

    static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "txt": return "text/plain; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "wasm": return "application/wasm"
        default: return "application/octet-stream"
        }
    }
}

/// 최소한의 HTTP/1.1 요청 해석 (GET·POST, Content-Length 본문)
struct Request {
    var method: String
    var path: String
    var body: Data

    static func parse(_ data: Data) -> Request? {
        guard let headEnd = data.range(of: Data("\r\n\r\n".utf8)) else { return nil }
        guard let head = String(data: data[..<headEnd.lowerBound], encoding: .utf8) else { return nil }
        let lines = head.components(separatedBy: "\r\n")
        let first = lines.first?.split(separator: " ") ?? []
        guard first.count >= 2 else { return nil }
        var length = 0
        for line in lines.dropFirst() {
            let parts = line.split(separator: ":", maxSplits: 1)
            if parts.count == 2, parts[0].trimmingCharacters(in: .whitespaces).lowercased() == "content-length" {
                length = Int(parts[1].trimmingCharacters(in: .whitespaces)) ?? 0
            }
        }
        let bodyStart = headEnd.upperBound
        guard data.count - bodyStart >= length else { return nil } // 본문을 더 받아야 함
        let target = String(first[1])
        let pathOnly = target.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
        return Request(
            method: String(first[0]),
            path: pathOnly.removingPercentEncoding ?? pathOnly,
            body: data.subdata(in: bodyStart..<(bodyStart + length))
        )
    }
}
