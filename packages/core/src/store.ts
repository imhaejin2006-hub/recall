import { openDB, type IDBPDatabase } from 'idb';

/**
 * 로컬 우선 저장소 추상화. 브라우저에서는 IndexedDB, 테스트·Node 평가에서는 메모리 구현을 쓴다.
 * 모든 대화 데이터는 이 기기 안에만 저장된다(10.1, 10.2).
 */
export type StoreName = 'sources' | 'conversations' | 'participants' | 'messages' | 'segments' | 'bookmarks' | 'meta';

export const INDEXED_STORES: StoreName[] = ['messages', 'segments', 'bookmarks'];

export interface RecordStore {
  get<T>(store: StoreName, id: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  /** messages / segments / bookmarks 의 conversationId 인덱스 조회 */
  getByConversation<T>(store: 'messages' | 'segments' | 'bookmarks', conversationId: string): Promise<T[]>;
  putMany<T extends { id: string }>(store: StoreName, records: T[]): Promise<void>;
  deleteMany(store: StoreName, ids: string[]): Promise<void>;
  clearAll(): Promise<void>;
}

export class MemoryRecordStore implements RecordStore {
  private data = new Map<StoreName, Map<string, unknown>>();

  private table(store: StoreName) {
    let t = this.data.get(store);
    if (!t) this.data.set(store, (t = new Map()));
    return t;
  }

  async get<T>(store: StoreName, id: string) {
    return this.table(store).get(id) as T | undefined;
  }
  async getAll<T>(store: StoreName) {
    return [...this.table(store).values()] as T[];
  }
  async getByConversation<T>(store: 'messages' | 'segments' | 'bookmarks', conversationId: string) {
    return [...this.table(store).values()].filter(
      (r) => (r as { conversationId: string }).conversationId === conversationId,
    ) as T[];
  }
  async putMany<T extends { id: string }>(store: StoreName, records: T[]) {
    const t = this.table(store);
    for (const r of records) t.set(r.id, structuredClone(r));
  }
  async deleteMany(store: StoreName, ids: string[]) {
    const t = this.table(store);
    for (const id of ids) t.delete(id);
  }
  async clearAll() {
    this.data.clear();
  }

  /** 영속화(예: 암호화 파일 저장)를 위한 전체 스냅샷 */
  exportTables(): Partial<Record<StoreName, unknown[]>> {
    const out: Partial<Record<StoreName, unknown[]>> = {};
    for (const [name, t] of this.data) out[name] = [...t.values()];
    return out;
  }

  importTables(tables: Partial<Record<StoreName, unknown[]>>) {
    this.data.clear();
    for (const [name, rows] of Object.entries(tables) as [StoreName, { id: string }[]][]) {
      this.data.set(name, new Map(rows.map((r) => [r.id, r])));
    }
  }
}

const ALL_STORES: StoreName[] = ['sources', 'conversations', 'participants', 'messages', 'segments', 'bookmarks', 'meta'];

export class IdbRecordStore implements RecordStore {
  private constructor(private readonly db: IDBPDatabase) {}

  static async open(name = 'recall', factory?: IDBFactory): Promise<IdbRecordStore> {
    const prev = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (factory) (globalThis as { indexedDB?: IDBFactory }).indexedDB = factory;
    try {
      const db = await openDB(name, 1, {
        upgrade(db) {
          for (const s of ALL_STORES) {
            const os = db.createObjectStore(s, { keyPath: 'id' });
            if (INDEXED_STORES.includes(s)) os.createIndex('conversationId', 'conversationId');
          }
        },
      });
      return new IdbRecordStore(db);
    } finally {
      if (factory) (globalThis as { indexedDB?: IDBFactory }).indexedDB = prev;
    }
  }

  async get<T>(store: StoreName, id: string) {
    return (await this.db.get(store, id)) as T | undefined;
  }
  async getAll<T>(store: StoreName) {
    return (await this.db.getAll(store)) as T[];
  }
  async getByConversation<T>(store: 'messages' | 'segments' | 'bookmarks', conversationId: string) {
    return (await this.db.getAllFromIndex(store, 'conversationId', conversationId)) as T[];
  }
  async putMany<T extends { id: string }>(store: StoreName, records: T[]) {
    if (!records.length) return;
    const tx = this.db.transaction(store, 'readwrite');
    await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
  }
  async deleteMany(store: StoreName, ids: string[]) {
    if (!ids.length) return;
    const tx = this.db.transaction(store, 'readwrite');
    await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  }
  async clearAll() {
    const tx = this.db.transaction(ALL_STORES, 'readwrite');
    await Promise.all([...ALL_STORES.map((s) => tx.objectStore(s).clear()), tx.done]);
  }

  close() {
    this.db.close();
  }
}
