import { describe, expect, it } from 'vitest';
import { MemoryRecordStore, RecallService, parseFiles, parseTelegramExport, telegramChatKey, telegramText } from '../src';
import { readFixture } from './helpers';

describe('Telegram Desktop 내보내기', () => {
  const chats = parseTelegramExport(JSON.parse(readFixture('telegram/result.json')), 'result.json');

  it('서비스 메시지 제외, 서식 조각 합치기, 사진·원본 ID 보존', () => {
    expect(chats).toHaveLength(1);
    const c = chats[0]!;
    expect(c.platform).toBe('telegram');
    expect(c.title).toBe('사진동아리 운영진');
    expect(c.externalId).toBe('1987654321');
    expect(c.participants.sort()).toEqual(['도윤', '태오', '하린']);
    expect(c.messages.find((m) => m.text.startsWith('1안'))!.text).toBe('1안 가평 펜션 1인 6만원, 2안 춘천 캠핑장 1인 3만5천원');
    expect(c.messages.find((m) => m.type === 'photo')?.attachment).toContain('photo_1');
    expect(c.messages.every((m) => m.originalId)).toBe(true);
    expect(c.messages).toHaveLength(12);
  });

  it('전체 내보내기 형식(chats.list)도 읽는다', () => {
    const full = { chats: { list: [JSON.parse(readFixture('telegram/result.json'))] } };
    expect(parseFiles([{ name: 'result.json', data: JSON.stringify(full) }]).conversations).toHaveLength(1);
  });

  it('Bot API chat id 와 내보내기 id 를 같은 키로 맞춘다', () => {
    expect(telegramChatKey(-1001987654321, 'bot')).toBe('1987654321');
    expect(telegramChatKey(1987654321, 'export')).toBe('1987654321');
    expect(telegramChatKey(-4567, 'bot')).toBe('4567');
    expect(telegramChatKey(12345, 'bot')).toBe('12345');
    expect(telegramText(['a', { type: 'bold', text: 'b' }])).toBe('ab');
  });
});

describe('appendLive (API 커넥터 경로)', () => {
  it('새 메시지 추가, 같은 원본 ID의 수정 반영, 내보내기와 중복 제거', async () => {
    const svc = new RecallService(new MemoryRecordStore());
    await svc.importFiles([{ name: 'result.json', data: readFixture('telegram/result.json') }]);
    const base = (await svc.stats()).messages;

    const live = (id: string, text: string, ts: number) => ({
      platform: 'telegram' as const,
      title: '사진동아리 운영진',
      participants: ['태오'],
      externalId: telegramChatKey(-1001987654321, 'bot'),
      sourceFile: 'bot',
      messages: [{ sender: '태오', sentAt: ts, text, type: 'text' as const, originalId: id }],
    });
    const opts = { sourceId: 'src_tg_live', archiveName: 'Telegram 봇' };

    // 내보내기에 이미 있는 메시지(id 313)를 봇이 다시 받아도 중복이 생기지 않음
    const dup = await svc.appendLive(live('313', '다음 주 전시회 포스터 인쇄소 마감이 수요일이래', 0), opts);
    expect(dup.added).toBe(0);

    const a = await svc.appendLive(live('400', '포스터 인쇄비는 동아리 카드로 결제할게', Date.UTC(2024, 10, 3)), opts);
    expect(a.added).toBe(1);
    const e = await svc.appendLive(live('400', '포스터 인쇄비는 회비 통장으로 결제할게', Date.UTC(2024, 10, 3)), opts);
    expect(e.edited).toBe(1);
    expect((await svc.stats()).messages).toBe(base + 1);
    expect((await svc.listConversations())).toHaveLength(1);

    const res = await svc.search('회비 통장 결제');
    expect(res.results[0]!.messages.some((m) => m.text.includes('회비 통장으로'))).toBe(true);
    expect((await svc.search('동아리 카드로 결제')).results.flatMap((r) => r.messages).some((m) => m.text.includes('동아리 카드'))).toBe(false);
  });
});
