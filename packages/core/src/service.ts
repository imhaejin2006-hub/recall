import type { Embedder } from './embedding';
import { ImportStateMachine } from './importState';
import { compareMessages, mergeMessages, normalizeConversation } from './normalize';
import { parseFiles, type ImportFile } from './parsers';
import { HybridSearcher, pickHighlights, type SearchResponse, type SearchResult } from './search';
import { segmentConversation, type SegmentOptions } from './segment';
import type { RecordStore } from './store';
import { id } from './text';
import type {
  Bookmark,
  Conversation,
  ConversationSegment,
  DataSource,
  ImportStatus,
  Message,
  ParsedConversation,
  Participant,
  SearchFilters,
} from './types';

export interface ImportProgress {
  status: ImportStatus;
  detail: string;
  done?: number;
  total?: number;
}

export interface ImportReport {
  source: DataSource;
  added: number;
  duplicates: number;
  conversations: number;
  skipped: { name: string; reason: string }[];
  history: ImportStatus[];
}

export interface ResultWithContext extends SearchResult {
  messages: Message[];
  highlightMessageIds: string[];
}

export interface SearchWithContext extends Omit<SearchResponse, 'results'> {
  results: ResultWithContext[];
}

/**
 * Recall Search 의 애플리케이션 서비스: 가져오기 → 정규화 → 세그먼트 → 임베딩 → 검색 → 읽기 전용 조회 → 삭제.
 * 저장소 구현(IndexedDB/메모리)과 임베더(Transformers.js/테스트용)를 주입받는다.
 */
export class RecallService {
  private searcher: HybridSearcher | null = null;

  constructor(
    private readonly store: RecordStore,
    private readonly opts: { segment?: SegmentOptions; now?: () => number } = {},
  ) {}

  private now() {
    return this.opts.now?.() ?? Date.now();
  }

  private invalidate() {
    this.searcher = null;
  }

  // ---------------- 가져오기 ----------------

  async importFiles(
    files: ImportFile[],
    opts: { embedder?: Embedder | null; onProgress?: (p: ImportProgress) => void; archiveName?: string } = {},
  ): Promise<ImportReport> {
    const sm = new ImportStateMachine();
    const at = this.now();
    const archiveName = opts.archiveName ?? files.map((f) => f.name).join(', ');
    const source: DataSource = {
      id: id('src', archiveName, at, Math.random()),
      platform: 'mixed',
      archiveName,
      importedAt: at,
      importStatus: sm.to('VALIDATING'),
      messageCount: 0,
      duplicateCount: 0,
      conversationIds: [],
    };
    const report = (skipped: ImportReport['skipped'], added = 0, conversations = 0): ImportReport => ({
      source,
      added,
      duplicates: source.duplicateCount,
      conversations,
      skipped,
      history: sm.history,
    });
    const progress = (detail: string, done?: number, total?: number) =>
      opts.onProgress?.({ status: sm.state, detail, done, total });
    progress('파일 형식을 확인하고 있어요');

    const parsed = parseFiles(files);
    if (parsed.conversations.length === 0) {
      source.importStatus = sm.to('ERROR');
      source.error = parsed.skipped.map((s) => `${s.name}: ${s.reason}`).join('\n') || '가져올 대화가 없습니다.';
      await this.store.putMany('sources', [source]);
      progress(source.error);
      return report(parsed.skipped);
    }

    try {
      source.importStatus = sm.to('PARSING');
      const platforms = new Set(parsed.conversations.map((c) => c.platform));
      source.platform = platforms.size === 1 ? [...platforms][0]! : 'mixed';
      await this.store.putMany('sources', [source]);

      let added = 0;
      const touchedConvs: string[] = [];
      for (const [i, pc] of parsed.conversations.entries()) {
        progress(`메시지 정리 중: ${pc.title}`, i, parsed.conversations.length);
        const norm = normalizeConversation(pc, source.id, at);
        const convId = norm.conversation.id;
        const existingConv = await this.store.get<Conversation>('conversations', convId);
        const existingMsgs = existingConv ? await this.store.getByConversation<Message>('messages', convId) : [];
        const merged = mergeMessages(existingMsgs, norm.messages);
        added += merged.added.length;
        source.duplicateCount += merged.duplicates;
        await this.store.putMany('messages', [...merged.added, ...merged.touched]);
        await this.store.putMany('participants', norm.participants);
        const conv: Conversation = existingConv
          ? {
              ...existingConv,
              participantIds: [...new Set([...existingConv.participantIds, ...norm.conversation.participantIds])],
              sourceIds: [...new Set([...existingConv.sourceIds, source.id])],
              lastImportedAt: at,
            }
          : norm.conversation;
        this.recount(conv, merged.merged);
        await this.store.putMany('conversations', [conv]);
        if (!source.conversationIds.includes(convId)) source.conversationIds.push(convId);
        touchedConvs.push(convId);
      }
      source.messageCount = added;

      source.importStatus = sm.to('INDEXING');
      await this.store.putMany('sources', [source]);
      progress('맥락 단위로 대화를 묶고 있어요');
      for (const convId of new Set(touchedConvs)) await this.resegment(convId);
      if (opts.embedder) {
        await this.indexPending(opts.embedder, (done, total) => progress('의미 검색 색인 생성 중', done, total));
      }

      source.importStatus = sm.to('READY');
      await this.store.putMany('sources', [source]);
      this.invalidate();
      progress('검색할 준비가 됐어요');
      return report(parsed.skipped, added, new Set(touchedConvs).size);
    } catch (e) {
      source.importStatus = sm.to('ERROR');
      source.error = (e as Error).message;
      await this.store.putMany('sources', [source]);
      this.invalidate();
      progress(source.error);
      return report(parsed.skipped);
    }
  }

  /**
   * 승인된 API 커넥터(예: Telegram Bot API)가 받은 새 메시지를 하나의 고정 소스에 이어 붙인다.
   * 파일 가져오기와 같은 스키마·중복 제거·세그먼트 경로를 쓴다(제안서 4.2.1).
   * 같은 originalId 의 다른 내용은 "수정됨"으로 반영한다.
   */
  async appendLive(
    pc: ParsedConversation,
    opts: { sourceId: string; archiveName: string; embedder?: Embedder | null },
  ): Promise<{ added: number; edited: number; conversationId: string }> {
    const at = this.now();
    const source: DataSource = (await this.store.get<DataSource>('sources', opts.sourceId)) ?? {
      id: opts.sourceId,
      platform: pc.platform,
      archiveName: opts.archiveName,
      importedAt: at,
      importStatus: 'READY',
      messageCount: 0,
      duplicateCount: 0,
      conversationIds: [],
    };
    const norm = normalizeConversation(pc, source.id, at);
    const convId = norm.conversation.id;
    const existingConv = await this.store.get<Conversation>('conversations', convId);
    const existingMsgs = existingConv ? await this.store.getByConversation<Message>('messages', convId) : [];
    const merged = mergeMessages(existingMsgs, norm.messages);
    await this.store.putMany('messages', [...merged.added, ...merged.touched]);
    await this.store.putMany('participants', norm.participants);
    const conv: Conversation = existingConv
      ? {
          ...existingConv,
          title: pc.title || existingConv.title,
          participantIds: [...new Set([...existingConv.participantIds, ...norm.conversation.participantIds])],
          sourceIds: [...new Set([...existingConv.sourceIds, source.id])],
          lastImportedAt: at,
        }
      : norm.conversation;
    this.recount(conv, merged.merged);
    await this.store.putMany('conversations', [conv]);
    source.messageCount += merged.added.length;
    source.duplicateCount += merged.duplicates;
    if (!source.conversationIds.includes(convId)) source.conversationIds.push(convId);
    await this.store.putMany('sources', [source]);
    if (merged.added.length || merged.edited) {
      await this.resegment(convId);
      if (opts.embedder) await this.indexPending(opts.embedder);
    }
    this.invalidate();
    return { added: merged.added.length, edited: merged.edited, conversationId: convId };
  }

  private recount(conv: Conversation, msgs: Message[]) {
    conv.messageCount = msgs.length;
    conv.firstMessageAt = msgs[0]?.sentAt ?? 0;
    conv.lastMessageAt = msgs[msgs.length - 1]?.sentAt ?? 0;
  }

  /** 대화의 세그먼트를 다시 만든다. 내용이 같은 세그먼트(같은 ID)는 기존 임베딩을 재사용한다. */
  private async resegment(convId: string) {
    const msgs = (await this.store.getByConversation<Message>('messages', convId)).sort(compareMessages);
    const old = await this.store.getByConversation<ConversationSegment>('segments', convId);
    const oldById = new Map(old.map((s) => [s.id, s]));
    const participants = new Map(
      (await this.store.getAll<Participant>('participants')).map((p) => [p.id, p] as const),
    );
    const fresh = segmentConversation(convId, msgs, participants, this.opts.segment).map((s) => {
      const prev = oldById.get(s.id);
      return prev?.embedding
        ? { ...s, embedding: prev.embedding, embeddingModel: prev.embeddingModel, indexingStatus: prev.indexingStatus }
        : s;
    });
    const freshIds = new Set(fresh.map((s) => s.id));
    await this.store.deleteMany('segments', old.filter((s) => !freshIds.has(s.id)).map((s) => s.id));
    await this.store.putMany('segments', fresh);
  }

  /** 임베딩이 없거나 다른 모델로 만든 세그먼트를 (재)색인한다. 중단돼도 다시 호출하면 이어서 진행된다(11.2). */
  async indexPending(embedder: Embedder, onProgress?: (done: number, total: number) => void, batch = 16) {
    const all = await this.store.getAll<ConversationSegment>('segments');
    const pending = all.filter((s) => !s.embedding || s.embeddingModel !== embedder.modelId);
    for (let i = 0; i < pending.length; i += batch) {
      const chunk = pending.slice(i, i + batch);
      const vecs = await embedder.embed(
        chunk.map((s) => s.combinedText),
        'passage',
      );
      chunk.forEach((s, j) => {
        s.embedding = vecs[j]!;
        s.embeddingModel = embedder.modelId;
        s.indexingStatus = 'embedded';
      });
      await this.store.putMany('segments', chunk);
      onProgress?.(Math.min(i + batch, pending.length), pending.length);
    }
    if (pending.length) this.invalidate();
    return pending.length;
  }

  // ---------------- 조회 ----------------

  listSources() {
    return this.store.getAll<DataSource>('sources').then((s) => s.sort((a, b) => b.importedAt - a.importedAt));
  }
  listConversations() {
    return this.store.getAll<Conversation>('conversations').then((c) => c.sort((a, b) => b.lastMessageAt - a.lastMessageAt));
  }
  getConversation(id: string) {
    return this.store.get<Conversation>('conversations', id);
  }
  async getParticipants(): Promise<Map<string, Participant>> {
    return new Map((await this.store.getAll<Participant>('participants')).map((p) => [p.id, p] as const));
  }
  async getMessages(convId: string): Promise<Message[]> {
    return (await this.store.getByConversation<Message>('messages', convId)).sort(compareMessages);
  }
  async stats() {
    const [sources, conversations, messages, segments] = await Promise.all([
      this.store.getAll<DataSource>('sources'),
      this.store.getAll<Conversation>('conversations'),
      this.store.getAll<Message>('messages'),
      this.store.getAll<ConversationSegment>('segments'),
    ]);
    const embedded = segments.filter((s) => s.embedding);
    const approxBytes =
      messages.reduce((n, m) => n + m.text.length * 2 + 200, 0) +
      embedded.reduce((n, s) => n + (s.embedding?.byteLength ?? 0) + s.combinedText.length * 2, 0);
    return {
      sources: sources.length,
      conversations: conversations.length,
      messages: messages.length,
      segments: segments.length,
      embeddedSegments: embedded.length,
      embeddingModels: [...new Set(embedded.map((s) => s.embeddingModel))],
      approxBytes,
    };
  }

  // ---------------- 검색 ----------------

  private async getSearcher(): Promise<HybridSearcher> {
    if (this.searcher) return this.searcher;
    const [segments, convs, participants] = await Promise.all([
      this.store.getAll<ConversationSegment>('segments'),
      this.store.getAll<Conversation>('conversations'),
      this.getParticipants(),
    ]);
    this.searcher = new HybridSearcher({
      segments,
      conversations: new Map(convs.map((c) => [c.id, c] as const)),
      participants,
    });
    return this.searcher;
  }

  async search(
    query: string,
    opts: { embedder?: Embedder | null; filters?: SearchFilters; limit?: number; highlightWithEmbeddings?: number } = {},
  ): Promise<SearchWithContext> {
    const searcher = await this.getSearcher();
    const q = query.trim();
    if (!q) return { mode: 'keyword', results: [], insufficientQuery: true, queryHints: { participants: [], period: null } };
    const queryEmbedding = opts.embedder ? (await opts.embedder.embed([q], 'query'))[0]! : null;
    const res = searcher.search(q, {
      filters: opts.filters,
      queryEmbedding,
      embeddingModel: opts.embedder?.modelId ?? null,
      limit: opts.limit ?? 10,
    });
    const semanticHighlights = opts.highlightWithEmbeddings ?? 5;
    const results: ResultWithContext[] = [];
    for (const [rank, r] of res.results.entries()) {
      const convMsgs = await this.store.getByConversation<Message>('messages', r.conversation.id);
      const byId = new Map(convMsgs.map((m) => [m.id, m]));
      const messages = r.segment.messageIds.map((mid) => byId.get(mid)).filter((m): m is Message => !!m);
      let messageEmbeddings: Float32Array[] | null = null;
      if (opts.embedder && queryEmbedding && res.mode === 'hybrid' && rank < semanticHighlights) {
        messageEmbeddings = await opts.embedder.embed(
          messages.map((m) => m.text),
          'passage',
        );
      }
      results.push({ ...r, messages, highlightMessageIds: pickHighlights(q, messages, { queryEmbedding, messageEmbeddings }) });
    }
    return { ...res, results };
  }

  // ---------------- 북마크 ----------------

  async addBookmark(b: { conversationId: string; messageId?: string | null; segmentId?: string | null; folderName?: string; note?: string | null }) {
    const bm: Bookmark = {
      id: id('bm', b.conversationId, b.messageId ?? '', b.segmentId ?? ''),
      conversationId: b.conversationId,
      messageId: b.messageId ?? null,
      segmentId: b.segmentId ?? null,
      folderName: b.folderName ?? '기본',
      personalNote: b.note ?? null,
      createdAt: this.now(),
    };
    await this.store.putMany('bookmarks', [bm]);
    return bm;
  }
  removeBookmark(id: string) {
    return this.store.deleteMany('bookmarks', [id]);
  }
  listBookmarks() {
    return this.store.getAll<Bookmark>('bookmarks').then((b) => b.sort((a, c) => c.createdAt - a.createdAt));
  }

  // ---------------- 삭제 (10.1: 대화 삭제 시 색인·임베딩·북마크도 함께 삭제) ----------------

  async deleteConversation(convId: string) {
    const [msgs, segs, bms] = await Promise.all([
      this.store.getByConversation<Message>('messages', convId),
      this.store.getByConversation<ConversationSegment>('segments', convId),
      this.store.getByConversation<Bookmark>('bookmarks', convId),
    ]);
    await this.store.deleteMany('messages', msgs.map((m) => m.id));
    await this.store.deleteMany('segments', segs.map((s) => s.id));
    await this.store.deleteMany('bookmarks', bms.map((b) => b.id));
    await this.store.deleteMany('conversations', [convId]);
    const sources = await this.store.getAll<DataSource>('sources');
    const changed = sources.filter((s) => s.conversationIds.includes(convId));
    for (const s of changed) s.conversationIds = s.conversationIds.filter((c) => c !== convId);
    await this.store.putMany('sources', changed);
    await this.gcParticipants();
    this.invalidate();
  }

  /** 아카이브 하나를 지운다. 다른 아카이브에도 들어 있던 메시지는 남긴다. */
  async deleteSource(sourceId: string) {
    const source = await this.store.get<DataSource>('sources', sourceId);
    if (!source) return;
    for (const convId of source.conversationIds) {
      const conv = await this.store.get<Conversation>('conversations', convId);
      if (!conv) continue;
      const msgs = await this.store.getByConversation<Message>('messages', convId);
      const remove: string[] = [];
      const keep: Message[] = [];
      for (const m of msgs) {
        m.sourceIds = m.sourceIds.filter((s) => s !== sourceId);
        if (m.sourceIds.length) keep.push(m);
        else remove.push(m.id);
      }
      if (keep.length === 0) {
        await this.deleteConversation(convId);
        continue;
      }
      await this.store.deleteMany('messages', remove);
      await this.store.putMany('messages', keep);
      conv.sourceIds = conv.sourceIds.filter((s) => s !== sourceId);
      this.recount(conv, keep.sort(compareMessages));
      await this.store.putMany('conversations', [conv]);
      await this.resegment(convId);
    }
    await this.store.deleteMany('sources', [sourceId]);
    await this.gcParticipants();
    this.invalidate();
  }

  async deleteAll() {
    await this.store.clearAll();
    this.invalidate();
  }

  private async gcParticipants() {
    const convs = await this.store.getAll<Conversation>('conversations');
    const used = new Set(convs.flatMap((c) => c.participantIds));
    const all = await this.store.getAll<Participant>('participants');
    await this.store.deleteMany('participants', all.filter((p) => !used.has(p.id)).map((p) => p.id));
  }
}
