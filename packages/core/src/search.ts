import { Bm25Index } from './bm25';
import { cosine } from './embedding';
import { nfc, tokenize, words } from './text';
import type { Conversation, ConversationSegment, Message, Participant, SearchFilters } from './types';

/**
 * 하이브리드 검색(4.3, 5.4): 의미 유사도 60% + 키워드(BM25) 20% + 메타데이터 20%.
 * 의미 검색을 쓸 수 없으면(모델 미로딩 등) 키워드·메타데이터 가중치만 재정규화해 사용하고,
 * 결과에 mode = 'keyword' 로 표시한다.
 */

export interface Weights {
  semantic: number;
  keyword: number;
  metadata: number;
}
export const DEFAULT_WEIGHTS: Weights = { semantic: 0.6, keyword: 0.2, metadata: 0.2 };

export interface SearchCorpus {
  segments: ConversationSegment[];
  conversations: Map<string, Conversation>;
  participants: Map<string, Participant>;
}

export type Confidence = 'strong' | 'partial' | 'weak';

export interface SearchResult {
  segment: ConversationSegment;
  conversation: Conversation;
  score: number;
  components: { semantic: number | null; keyword: number; metadata: number; cosine: number | null };
  matchedTerms: string[];
  matchedParticipants: string[];
  dateMatched: boolean;
  confidence: Confidence;
  /** 자동 생성 설명 — UI에서 원문 메시지와 시각적으로 구분해 표시해야 한다(4.4) */
  explanation: string;
}

export interface SearchResponse {
  mode: 'hybrid' | 'keyword';
  results: SearchResult[];
  insufficientQuery: boolean;
  queryHints: { participants: string[]; period: string | null };
}

export interface SearchOptions {
  filters?: SearchFilters;
  queryEmbedding?: Float32Array | null;
  embeddingModel?: string | null;
  limit?: number;
  weights?: Weights;
}

interface Period {
  from: number;
  to: number;
  label: string;
}

/** 질문 속 "2024년", "7월", "2024년 7월", "2024-07" 같은 명시적 날짜 표현만 해석한다. */
export function parsePeriod(query: string): Period | null {
  const q = nfc(query);
  const iso = /(\d{4})[-./](\d{1,2})(?![\d])/.exec(q);
  const y = iso ? +iso[1]! : /(\d{4})\s*년/.exec(q)?.[1];
  const m = iso ? +iso[2]! : /(?<!\d)(\d{1,2})\s*월/.exec(q)?.[1];
  if (y === undefined && m === undefined) return null;
  const year = y !== undefined ? +y : null;
  const month = m !== undefined ? +m : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (year !== null && month !== null)
    return { from: new Date(year, month - 1, 1).getTime(), to: new Date(year, month, 1).getTime(), label: `${year}년 ${month}월` };
  if (year !== null) return { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime(), label: `${year}년` };
  // 연도 없는 "7월" — 모든 해의 7월
  return { from: Number.NaN, to: month!, label: `${month}월` };
}

function inPeriod(ts: number, p: Period): boolean {
  if (Number.isNaN(p.from)) return new Date(ts).getMonth() + 1 === p.to;
  return ts >= p.from && ts < p.to;
}

export class HybridSearcher {
  private readonly bm25: Bm25Index;
  private readonly segmentTokens = new Map<string, Set<string>>();

  constructor(private readonly corpus: SearchCorpus) {
    this.bm25 = new Bm25Index(corpus.segments.map((s) => ({ id: s.id, text: s.combinedText })));
    for (const s of corpus.segments) this.segmentTokens.set(s.id, new Set(tokenize(s.combinedText)));
  }

  get size(): number {
    return this.corpus.segments.length;
  }

  private passesFilters(s: ConversationSegment, conv: Conversation | undefined, f?: SearchFilters): boolean {
    if (!f || !conv) return !!conv;
    if (f.platforms?.length && !f.platforms.includes(conv.platform)) return false;
    if (f.conversationIds?.length && !f.conversationIds.includes(conv.id)) return false;
    if (f.participantIds?.length && !f.participantIds.some((p) => conv.participantIds.includes(p))) return false;
    if (f.from !== undefined && s.endTimestamp < f.from) return false;
    if (f.to !== undefined && s.startTimestamp > f.to) return false;
    return true;
  }

  /** 질문에 등장하는 참여자 이름(2자 이상) */
  private mentionedParticipants(query: string): Participant[] {
    const q = nfc(query).toLowerCase();
    return [...this.corpus.participants.values()].filter((p) =>
      [p.displayName, p.userDefinedAlias].some((n) => n && n.length >= 2 && q.includes(n.toLowerCase())),
    );
  }

  search(query: string, opts: SearchOptions = {}): SearchResponse {
    const w = opts.weights ?? DEFAULT_WEIGHTS;
    const limit = opts.limit ?? 10;
    const qWords = words(query);
    const insufficientQuery = tokenize(query).length < 3;
    const mentioned = this.mentionedParticipants(query);
    const period = parsePeriod(query);
    const queryHints = { participants: mentioned.map((p) => p.displayName), period: period?.label ?? null };

    const candidates = this.corpus.segments.filter((s) =>
      this.passesFilters(s, this.corpus.conversations.get(s.conversationId), opts.filters),
    );
    const useSemantic =
      !!opts.queryEmbedding &&
      candidates.some((s) => s.embedding && (!opts.embeddingModel || s.embeddingModel === opts.embeddingModel));

    const bm = this.bm25.score(query, new Set(candidates.map((s) => s.id)));
    const bmMax = Math.max(0, ...bm.values());

    const cosines = new Map<string, number>();
    if (useSemantic) {
      for (const s of candidates)
        if (s.embedding && (!opts.embeddingModel || s.embeddingModel === opts.embeddingModel))
          cosines.set(s.id, cosine(opts.queryEmbedding!, s.embedding));
    }
    const cosVals = [...cosines.values()];
    const cMin = Math.min(...cosVals);
    const cMax = Math.max(...cosVals);

    const hasMetaSignal = mentioned.length > 0 || period !== null;
    const weights = useSemantic
      ? w
      : { semantic: 0, keyword: w.keyword / (w.keyword + w.metadata), metadata: w.metadata / (w.keyword + w.metadata) };

    const results: SearchResult[] = [];
    for (const s of candidates) {
      const conv = this.corpus.conversations.get(s.conversationId)!;
      const keyword = bmMax > 0 ? (bm.get(s.id) ?? 0) / bmMax : 0;
      const cos = cosines.get(s.id) ?? null;
      const semantic = cos === null ? (useSemantic ? 0 : null) : cMax > cMin ? (cos - cMin) / (cMax - cMin) : 1;

      const matchedParticipants = mentioned.filter((p) => conv.participantIds.includes(p.id)).map((p) => p.displayName);
      const dateMatched = period ? inPeriod(s.startTimestamp, period) : false;
      let metadata = 0;
      if (hasMetaSignal) {
        const parts: number[] = [];
        if (mentioned.length) parts.push(matchedParticipants.length ? 1 : 0);
        if (period) parts.push(dateMatched ? 1 : 0);
        metadata = parts.reduce((a, b) => a + b, 0) / parts.length;
      }

      const score = weights.semantic * (semantic ?? 0) + weights.keyword * keyword + weights.metadata * metadata;
      if (score <= 0) continue;

      const segToks = this.segmentTokens.get(s.id)!;
      const matchedTerms = qWords.filter((qw) => {
        const toks = tokenize(qw).filter((t) => t.length > 1 || !/[가-힣]/.test(t));
        return toks.length > 0 && toks.some((t) => segToks.has(t));
      });

      const confidence: Confidence = score >= 0.65 ? 'strong' : score >= 0.35 ? 'partial' : 'weak';
      results.push({
        segment: s,
        conversation: conv,
        score,
        components: { semantic, keyword, metadata, cosine: cos },
        matchedTerms,
        matchedParticipants,
        dateMatched,
        confidence,
        explanation: explain({ semantic, keyword, matchedTerms, matchedParticipants, dateMatched, period, useSemantic }),
      });
    }
    results.sort((a, b) => b.score - a.score);
    return { mode: useSemantic ? 'hybrid' : 'keyword', results: results.slice(0, limit), insufficientQuery, queryHints };
  }
}

function explain(x: {
  semantic: number | null;
  keyword: number;
  matchedTerms: string[];
  matchedParticipants: string[];
  dateMatched: boolean;
  period: Period | null;
  useSemantic: boolean;
}): string {
  const parts: string[] = [];
  if (x.useSemantic && x.semantic !== null) {
    const level = x.semantic >= 0.8 ? '높음' : x.semantic >= 0.5 ? '보통' : '낮음';
    parts.push(`질문과 대화 맥락의 의미 유사도 ${level}`);
  }
  if (x.matchedTerms.length) parts.push(`겹치는 단어: ${[...new Set(x.matchedTerms)].slice(0, 5).join(', ')}`);
  if (x.matchedParticipants.length) parts.push(`참여자 일치: ${x.matchedParticipants.join(', ')}`);
  if (x.period) parts.push(x.dateMatched ? `날짜 일치: ${x.period.label}` : `날짜(${x.period.label})는 일치하지 않음`);
  if (x.useSemantic && !x.matchedTerms.length) parts.push('정확한 단어 일치 없이 의미로 찾은 결과');
  return parts.join(' · ');
}

/**
 * 세그먼트 안에서 질문과 가장 관련 있는 원문 메시지 고르기.
 * 메시지 임베딩이 있으면 의미 유사도, 없으면 바이그램 겹침으로 고른다.
 */
export function pickHighlights(
  query: string,
  messages: Message[],
  opts: { queryEmbedding?: Float32Array | null; messageEmbeddings?: Float32Array[] | null; max?: number } = {},
): string[] {
  const max = opts.max ?? 2;
  const qToks = new Set(tokenize(query).filter((t) => t.length > 1));
  const scored = messages.map((m, i) => {
    const toks = tokenize(m.text).filter((t) => t.length > 1);
    const overlap = toks.filter((t) => qToks.has(t)).length / Math.sqrt(toks.length + 1);
    const sem =
      opts.queryEmbedding && opts.messageEmbeddings?.[i] ? cosine(opts.queryEmbedding, opts.messageEmbeddings[i]!) : 0;
    return { id: m.id, s: sem + 0.15 * overlap, overlap };
  });
  const hasSem = !!(opts.queryEmbedding && opts.messageEmbeddings);
  return scored
    .filter((x) => hasSem || x.overlap > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => x.id);
}
