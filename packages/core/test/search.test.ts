import { describe, expect, it } from 'vitest';
import {
  Bm25Index,
  HashEmbedder,
  ImportStateMachine,
  MemoryRecordStore,
  RecallService,
  normalizeConversation,
  parseKakaoTxt,
  parsePeriod,
  segmentConversation,
  tokenize,
} from '../src';
import { allFixtureFiles, readFixture } from './helpers';

describe('tokenize / BM25', () => {
  it('한국어는 음절 바이그램으로 조사 차이를 흡수한다', () => {
    expect(tokenize('숙소비가')).toEqual(expect.arrayContaining(['숙소', '소비', '비가']));
    expect(tokenize('ㅋㅋㅋ')).toEqual([]);
  });
  it('관련 문서가 더 높은 점수', () => {
    const idx = new Bm25Index([
      { id: 'a', text: '부산 숙소 에어비앤비 1박 18만원' },
      { id: 'b', text: '오늘 점심 국밥 맛집' },
    ]);
    const s = idx.score('숙소 가격');
    expect(s.get('a')).toBeGreaterThan(0);
    expect(s.has('b')).toBe(false);
  });
});

describe('정규화·세그먼트', () => {
  it('결정적 ID, 같은 분의 반복 메시지는 서로 다른 ID', () => {
    const pc = parseKakaoTxt(readFixture('kakaotalk_mobile_team.txt'), 'm.txt');
    const a = normalizeConversation(pc, 'src1', 0);
    const b = normalizeConversation(pc, 'src2', 0);
    expect(a.messages.map((m) => m.id)).toEqual(b.messages.map((m) => m.id));
    const kk = a.messages.filter((m) => m.text === 'ㅋㅋ');
    expect(new Set(kk.map((m) => m.id)).size).toBe(2);
    expect(kk.map((m) => m.ordinal)).toEqual([0, 1]);
  });
  it('시간 간격으로 세그먼트를 나눈다', () => {
    const n = normalizeConversation(parseKakaoTxt(readFixture('kakaotalk_pc_minji.txt'), 'pc.txt'), 's', 0);
    const segs = segmentConversation(n.conversation.id, n.messages, new Map(n.participants.map((p) => [p.id, p])));
    expect(segs).toHaveLength(4); // 날짜 4개
    expect(segs[0]!.combinedText).toContain('민지: 도윤아 다음달 부산');
  });
  it('질문 속 날짜 표현', () => {
    expect(parsePeriod('2024년 7월에 했던 얘기')?.label).toBe('2024년 7월');
    expect(parsePeriod('작년 얘기')).toBeNull();
  });
});

describe('가져오기 상태 머신 (7.2)', () => {
  it('허용된 전이만', () => {
    const sm = new ImportStateMachine();
    sm.to('VALIDATING');
    expect(() => sm.to('READY')).toThrow();
    sm.to('PARSING');
    sm.to('INDEXING');
    sm.to('READY');
    sm.to('DELETED');
    expect(sm.can('VALIDATING')).toBe(false);
  });
});

describe('RecallService (메모리 저장소 + 테스트 임베더)', () => {
  const make = async () => {
    const svc = new RecallService(new MemoryRecordStore());
    const embedder = new HashEmbedder();
    const report = await svc.importFiles(allFixtureFiles(), { embedder, archiveName: 'synthetic' });
    return { svc, embedder, report };
  };

  it('다섯 가지 형식을 모두 가져오고 READY 상태가 된다', async () => {
    const { svc, report } = await make();
    expect(report.history).toEqual(['EMPTY', 'VALIDATING', 'PARSING', 'INDEXING', 'READY']);
    expect(report.conversations).toBe(5);
    expect(report.skipped).toEqual([]);
    const st = await svc.stats();
    expect(st.conversations).toBe(5);
    expect(st.embeddedSegments).toBe(st.segments);
  });

  it('같은 아카이브를 다시 가져오면 중복이 생기지 않는다', async () => {
    const { svc, report } = await make();
    const before = (await svc.stats()).messages;
    const again = await svc.importFiles(allFixtureFiles());
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(report.added);
    expect((await svc.stats()).messages).toBe(before);
  });

  it('새 메시지가 추가된 아카이브는 병합된다', async () => {
    const { svc } = await make();
    const extra =
      readFixture('kakaotalk_pc_minji.txt') +
      '\n--------------- 2024년 11월 28일 목요일 ---------------\n[민지] [오후 7:00] 기말 끝나면 부산 사진 정리하자\n';
    const r = await svc.importFiles([{ name: 'newer.txt', data: extra }]);
    expect(r.added).toBe(1);
    const conv = (await svc.listConversations()).find((c) => c.title === '민지')!;
    expect(conv.sourceIds).toHaveLength(2);
    expect(new Date(conv.lastMessageAt).getDate()).toBe(28);
  });

  it('키워드·참여자·날짜·필터가 반영된 하이브리드 검색', async () => {
    const { svc, embedder } = await make();
    const res = await svc.search('민지랑 에어비앤비 18만원 얘기', { embedder });
    expect(res.mode).toBe('hybrid');
    const top = res.results[0]!;
    expect(top.conversation.title).toBe('민지');
    expect(top.matchedParticipants).toEqual(['민지']);
    expect(top.messages.find((m) => top.highlightMessageIds.includes(m.id))).toBeTruthy();
    expect(top.explanation).toContain('참여자 일치: 민지');

    const insta = await svc.search('책 돌려줘', { embedder, filters: { platforms: ['instagram'] } });
    expect(insta.results.every((r) => r.conversation.platform === 'instagram')).toBe(true);
    expect(insta.results[0]!.messages.some((m) => m.text.includes('통계학 책'))).toBe(true);

    const dated = await svc.search('2024년 8월 마감', { embedder });
    expect(dated.results[0]!.dateMatched).toBe(true);
  });

  it('임베더 없이도 키워드 모드로 동작한다', async () => {
    const svc = new RecallService(new MemoryRecordStore());
    await svc.importFiles(allFixtureFiles());
    const res = await svc.search('온기국밥');
    expect(res.mode).toBe('keyword');
    expect(res.results[0]!.messages.some((m) => m.text.includes('온기국밥'))).toBe(true);
  });

  it('아카이브 삭제 시 메시지·세그먼트·북마크·참여자까지 지운다', async () => {
    const { svc, report } = await make();
    const conv = (await svc.listConversations()).find((c) => c.title === '지호')!;
    const msgs = await svc.getMessages(conv.id);
    await svc.addBookmark({ conversationId: conv.id, messageId: msgs[0]!.id });
    await svc.deleteConversation(conv.id);
    expect(await svc.listBookmarks()).toHaveLength(0);
    expect((await svc.search('그만하는 게 맞는 것 같아')).results.every((r) => r.conversation.id !== conv.id)).toBe(true);
    expect([...(await svc.getParticipants()).values()].some((p) => p.displayName === '지호')).toBe(false);

    await svc.deleteSource(report.source.id);
    expect(await svc.stats()).toMatchObject({ conversations: 0, messages: 0, segments: 0 });
  });

  it('겹치는 두 아카이브 중 하나만 지우면 나머지 메시지는 남는다', async () => {
    const svc = new RecallService(new MemoryRecordStore());
    const a = await svc.importFiles([{ name: 'a.txt', data: readFixture('kakaotalk_pc_minji.txt') }]);
    await svc.importFiles([{ name: 'b.txt', data: readFixture('kakaotalk_pc_minji.txt') }]);
    const n = (await svc.stats()).messages;
    await svc.deleteSource(a.source.id);
    expect((await svc.stats()).messages).toBe(n);
  });

  it('잘못된 파일만 있으면 ERROR 상태와 이유를 남긴다', async () => {
    const svc = new RecallService(new MemoryRecordStore());
    const r = await svc.importFiles([{ name: 'x.png', data: new Uint8Array([0]) }]);
    expect(r.source.importStatus).toBe('ERROR');
    expect(r.source.error).toContain('지원하지 않는');
  });
});
