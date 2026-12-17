import Foundation

/// 공유 확장(RecallShare)이 넘겨준 대화 파일을 잠깐 보관하는 받은편지함.
///
/// 앱과 공유 확장이 함께 쓰는 App Group 폴더(group.dev.recall.ios.k7q2/RecallInbox)에 있다.
/// 확장이 파일을 넣고 앱을 열면, 웹앱이 /__inbox 로 가져간 뒤 /__inbox/clear 로 지운다.
/// 파일은 이 iPhone 안에서만 오간다.
final class Inbox {
    static let appGroup = "group.dev.recall.ios.k7q2" // RecallShare/ShareViewController.swift 와 같아야 함

    struct Item { let id: String; let name: String }

    private let dir: URL
    private let lock = NSLock()

    init() {
        let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)
            ?? FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
        dir = base.appendingPathComponent("RecallInbox", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    func save(name: String, data: Data) -> Bool {
        lock.lock(); defer { lock.unlock() }
        let id = UUID().uuidString
        let safeName = name.replacingOccurrences(of: "/", with: "_")
        do {
            try data.write(to: dir.appendingPathComponent(id), options: .completeFileProtection)
            try Data(safeName.utf8).write(to: dir.appendingPathComponent(id + ".name"))
            return true
        } catch {
            return false
        }
    }

    func list() -> [Item] {
        lock.lock(); defer { lock.unlock() }
        let files = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return files.filter { !$0.hasSuffix(".name") }.sorted().map { id in
            let name = (try? String(contentsOf: dir.appendingPathComponent(id + ".name"), encoding: .utf8)) ?? "shared.txt"
            return Item(id: id, name: name)
        }
    }

    func read(id: String) -> Data? {
        guard UUID(uuidString: id) != nil else { return nil }
        return try? Data(contentsOf: dir.appendingPathComponent(id))
    }

    func remove(ids: [String]) {
        lock.lock(); defer { lock.unlock() }
        for id in ids where UUID(uuidString: id) != nil {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(id))
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(id + ".name"))
        }
    }

    var isEmpty: Bool { list().isEmpty }
}
