import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HashEmbedder, MemoryRecordStore, RecallService } from '@recall/core';
import { TelegramApi, TelegramError } from '../src/api';
import { RecallTelegramBot } from '../src/bot';
import { chunk } from '../src/format';
import { EncryptedFileStore } from '../src/secureStore';
import { FakeTelegram } from './fakeTelegram';

const OWNER = 111;
const ADMIN = 222;
const MEMBER = 333;
const STRANGER = 444;
const GROUP = -1001987654321;
const user = (id: number, first_name: string) => ({ id, is_bot: false, first_name });
const group = { id: GROUP, type: 'supergroup' as const, title: '사진동아리 운영진' };
const dm = (id: number) => ({ id, type: 'private' as const, first_name: 'x' });
let mid = 1000;
const ts = (d: string) => Math.floor(new Date(d).getTime() / 1000);

function setup(opts: { embedder?: boolean } = {}) {
  const tg = new FakeTelegram();
  tg.members.set(`${GROUP}:${ADMIN}`, 'administrator');
  const api = new TelegramApi({ token: tg.token, fetch: tg.fetch, sleep: async () => {} });
  const store = new MemoryRecordStore();
  const service = new RecallService(store);
  const bot = new RecallTelegramBot({ api, service, store, ownerId: OWNER, embedder: opts.embedder ? new HashEmbedder() : null });
  const groupMsg = (from: number, name: string, text: string, date = '2024-11-05T20:00:00') =>
    tg.push({ message: { message_id: ++mid, date: ts(date), chat: group, from: user(from, name), text } });
  const dmMsg = (from: number, text: string) => tg.push({ message: { message_id: ++mid, date: ts('2024-11-06T10:00:00'), chat: dm(from), from: user(from, 'me'), text } });
  return { tg, bot, service, store, groupMsg, dmMsg };
}

describe('그룹 기록 — 동의 기반', () => {
  it('봇이 그룹에 들어오면 "기록하지 않음" 안내, 기본값은 기록 꺼짐', async () => {
    const { tg, bot, service, groupMsg } = setup();
    await bot.init();
    tg.push({
      my_chat_member: {
        chat: group,
        from: user(ADMIN, '관리자'),
        old_chat_member: { status: 'left', user: user(999, 'Recall') },
        new_chat_member: { status: 'member', user: user(999, 'Recall') },
      },
    });
    groupMsg(MEMBER, '태오', 'MT 회비는 1인 6만원이야');
    await bot.pollOnce();
    expect(tg.lastTo(GROUP)).toContain('지금은 아무것도 기록하지 않아요');
    expect((await service.stats()).messages).toBe(0);
  });

  it('봇을 넣어 새 그룹을 만들면(group_chat_created) 안내를 보낸다', async () => {
    const { tg, bot } = setup();
    await bot.init();
    tg.push({ message: { message_id: ++mid, date: 0, chat: group, from: user(ADMIN, '하린'), group_chat_created: true } });
    await bot.pollOnce();
    expect(tg.lastTo(GROUP)).toContain('지금은 아무것도 기록하지 않아요');
  });

  it('일반 멤버는 /record on 불가, 관리자가 켜면 공지 후 그 뒤 메시지만 저장', async () => {
    const { tg, bot, service, groupMsg } = setup();
    await bot.init();
    groupMsg(MEMBER, '태오', '/record on');
    groupMsg(MEMBER, '태오', '켜지기 전 메시지');
    await bot.pollOnce();
    expect(tg.lastTo(GROUP)).toContain('관리자만');

    groupMsg(ADMIN, '하린', '/record@recall_test_bot on');
    groupMsg(MEMBER, '태오', '예약금 20만원은 하린이가 먼저 냈어');
    groupMsg(MEMBER, '태오', '/othercmd@another_bot 무시');
    await bot.pollOnce();
    expect(tg.sent.some((s) => s.chat_id === GROUP && s.text.includes('기록을 시작해요'))).toBe(true);
    const msgs = await service.getMessages((await service.listConversations())[0]!.id);
    expect(msgs.map((m) => m.text)).toEqual(['예약금 20만원은 하린이가 먼저 냈어']);

    groupMsg(ADMIN, '하린', '/record off');
    groupMsg(MEMBER, '태오', '꺼진 뒤 메시지');
    await bot.pollOnce();
    expect((await service.stats()).messages).toBe(1);
  });

  it('수정된 메시지는 내용이 바뀌고, 봇·명령 메시지는 저장하지 않음', async () => {
    const { tg, bot, service, groupMsg } = setup();
    await bot.init();
    groupMsg(ADMIN, '하린', '/record on');
    groupMsg(MEMBER, '태오', '포스터 마감은 수요일');
    await bot.pollOnce();
    const id = mid;
    tg.push({ edited_message: { message_id: id, date: ts('2024-11-05T20:00:00'), edit_date: 1, chat: group, from: user(MEMBER, '태오'), text: '포스터 마감은 목요일' } });
    tg.push({ message: { message_id: ++mid, date: ts('2024-11-05T20:01:00'), chat: group, from: { id: 5, is_bot: true, first_name: 'OtherBot' }, text: '봇 메시지' } });
    await bot.pollOnce();
    const conv = (await service.listConversations())[0]!;
    expect((await service.getMessages(conv.id)).map((m) => m.text)).toEqual(['포스터 마감은 목요일']);
  });

  it('관리자 /forget 으로 그룹 기록 삭제 + 기록 꺼짐', async () => {
    const { tg, bot, service, groupMsg } = setup();
    await bot.init();
    groupMsg(ADMIN, '하린', '/record on');
    groupMsg(MEMBER, '태오', '삭제될 메시지');
    groupMsg(ADMIN, '하린', '/forget');
    groupMsg(MEMBER, '태오', '삭제 뒤 메시지');
    await bot.pollOnce();
    expect(tg.lastTo(GROUP)).toContain('삭제했고');
    expect((await service.stats()).messages).toBe(0);
  });

  it('그룹에서 /search 해도 결과를 보여주지 않음', async () => {
    const { tg, bot, groupMsg } = setup();
    await bot.init();
    groupMsg(MEMBER, '태오', '/search 예약금');
    await bot.pollOnce();
    expect(tg.lastTo(GROUP)).toContain('그룹에 보여주지 않아요');
  });
});

describe('개인 채팅 — 운영자 전용 검색', () => {
  async function seeded(embedder = false) {
    const s = setup({ embedder });
    await s.bot.init();
    s.groupMsg(ADMIN, '하린', '/record on');
    s.groupMsg(ADMIN, '하린', '가평 펜션 예약금 20만원 내가 먼저 냈어', '2024-09-06T18:30:00');
    s.groupMsg(MEMBER, '태오', '고생했어 회비 걷히면 바로 돌려줄게', '2024-09-06T18:31:00');
    s.groupMsg(MEMBER, '태오', '전시회 포스터 인쇄 마감은 수요일', '2024-11-02T09:00:00');
    await s.bot.pollOnce();
    return s;
  }

  it('/whoami 는 누구나, 검색은 운영자만', async () => {
    const { tg, bot, dmMsg } = await seeded();
    dmMsg(STRANGER, '/whoami');
    dmMsg(STRANGER, '예약금');
    await bot.pollOnce();
    expect(tg.sent.find((s) => s.chat_id === STRANGER)?.text).toContain(String(STRANGER));
    expect(tg.lastTo(STRANGER)).toContain('운영자 전용');
    expect(tg.lastTo(STRANGER)).not.toContain('펜션');
  });

  it('운영자가 문장으로 검색하면 결과·자동 설명·앞뒤 대화를 받는다', async () => {
    const { tg, bot, dmMsg } = await seeded(true);
    dmMsg(OWNER, '예약금 돌려주기로 한 대화');
    await bot.pollOnce();
    const out = tg.lastTo(OWNER);
    expect(out).toContain('의미+키워드 검색');
    expect(out).toContain('사진동아리 운영진');
    expect(out).toContain('자동 생성 설명');
    expect(out).toContain('회비 걷히면');
    expect(out).toContain('/context_1');

    dmMsg(OWNER, '/context_1');
    await bot.pollOnce();
    expect(tg.lastTo(OWNER)).toContain('앞뒤 대화');

    dmMsg(OWNER, '/status');
    await bot.pollOnce();
    expect(tg.lastTo(OWNER)).toContain('기록 중인 그룹');
  });

  it('Telegram Desktop 내보내기(result.json)를 보내면 과거 대화를 가져오고 봇 기록과 합쳐진다', async () => {
    const { tg, bot, service, dmMsg } = await seeded();
    const data = new Uint8Array(readFileSync(fileURLToPath(new URL('../../../fixtures/synthetic/telegram/result.json', import.meta.url))));
    tg.files.set('F1', { path: 'documents/result.json', data });
    tg.push({ message: { message_id: ++mid, date: 0, chat: dm(OWNER), from: user(OWNER, 'me'), document: { file_id: 'F1', file_name: 'result.json', file_size: data.byteLength } } });
    await bot.pollOnce();
    expect(tg.lastTo(OWNER)).toContain('✅');
    // 내보내기 chat id(1987654321)와 Bot API chat id(-1001987654321)가 같은 대화로 합쳐짐
    expect(await service.listConversations()).toHaveLength(1);

    dmMsg(OWNER, 'MT 장소 후보');
    await bot.pollOnce();
    expect(tg.lastTo(OWNER)).toContain('가평 펜션');
  });

  it('20MB 넘는 파일, 지원 안 하는 확장자는 거절', async () => {
    const { tg, bot } = await seeded();
    tg.push({ message: { message_id: ++mid, date: 0, chat: dm(OWNER), from: user(OWNER, 'me'), document: { file_id: 'X', file_name: 'big.json', file_size: 30 * 1024 * 1024 } } });
    tg.push({ message: { message_id: ++mid, date: 0, chat: dm(OWNER), from: user(OWNER, 'me'), document: { file_id: 'Y', file_name: 'a.pdf', file_size: 10 } } });
    await bot.pollOnce();
    expect(tg.sent.slice(-2).map((s) => s.text).join()).toMatch(/20MB[\s\S]*result\.json/);
  });

  it('/forget_all 은 확인 문구가 있어야 삭제', async () => {
    const { tg, bot, service, dmMsg } = await seeded();
    dmMsg(OWNER, '/forget_all');
    await bot.pollOnce();
    expect((await service.stats()).messages).toBeGreaterThan(0);
    dmMsg(OWNER, '/forget_all 확인');
    await bot.pollOnce();
    expect((await service.stats()).messages).toBe(0);
    expect(tg.lastTo(OWNER)).toContain('삭제했어요');
  });
});

describe('Bot API 클라이언트 — 오류 처리', () => {
  it('429 는 retry_after 만큼 기다렸다 재시도', async () => {
    const tg = new FakeTelegram();
    const waits: number[] = [];
    const api = new TelegramApi({ token: tg.token, fetch: tg.fetch, sleep: async (ms) => void waits.push(ms) });
    tg.failures.set('sendMessage', [{ error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } }]);
    await api.sendMessage(1, 'hi');
    expect(waits).toEqual([3000]);
    expect(tg.sent).toHaveLength(1);
  });

  it('5xx 는 백오프 재시도, 한도를 넘으면 오류', async () => {
    const tg = new FakeTelegram();
    const api = new TelegramApi({ token: tg.token, fetch: tg.fetch, sleep: async () => {}, maxRetries: 2 });
    tg.failures.set('getMe', Array(3).fill({ error_code: 502, description: 'Bad Gateway' }));
    await expect(api.getMe()).rejects.toMatchObject({ code: 502 });
  });

  it('잘못된/폐기된 토큰(401)과 409 충돌은 치명적 오류로 폴링 중단, 토큰은 메시지에 없음', async () => {
    const tg = new FakeTelegram();
    const revoked = new TelegramApi({ token: '123456:REVOKED_token_abcdefghijklmnopqrstu', fetch: tg.fetch, sleep: async () => {} });
    const err = (await revoked.getMe().catch((e) => e)) as TelegramError;
    expect(err).toBeInstanceOf(TelegramError);
    expect(err.fatal).toBe(true);
    expect(err.message).not.toContain('REVOKED');

    const api = new TelegramApi({ token: tg.token, fetch: tg.fetch, sleep: async () => {} });
    const bot = new RecallTelegramBot({ api, service: new RecallService(new MemoryRecordStore()), store: new MemoryRecordStore(), ownerId: OWNER, sleep: async () => {} });
    tg.failures.set('getUpdates', [{ error_code: 409, description: 'Conflict: terminated by other getUpdates request' }]);
    await expect(bot.run()).rejects.toMatchObject({ code: 409 });
  });

  it('형식이 틀린 토큰은 시작 전에 거절', () => {
    expect(() => new TelegramApi({ token: 'nope' })).toThrow('형식');
  });

  it('긴 답장은 4096자 이하로 나눈다', () => {
    const parts = chunk(Array.from({ length: 300 }, (_, i) => `줄 ${i} ` + 'x'.repeat(30)).join('\n'));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 4096)).toBe(true);
  });
});

describe('암호화 저장소', () => {
  it('파일에 평문이 없고, 같은 키로만 다시 열린다 (임베딩 포함)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'recall-tg-'));
    const path = join(dir, 'data.enc');
    const store = EncryptedFileStore.open(path, 'correct horse battery');
    const svc = new RecallService(store);
    await svc.importFiles([{ name: 'r.json', data: readFileSync(fileURLToPath(new URL('../../../fixtures/synthetic/telegram/result.json', import.meta.url))) }], {
      embedder: new HashEmbedder(),
    });
    await store.flush();
    const raw = readFileSync(path, 'utf8');
    expect(raw).not.toContain('펜션');
    expect(raw).not.toContain('하린');

    const reopened = new RecallService(EncryptedFileStore.open(path, 'correct horse battery'));
    expect((await reopened.stats()).embeddedSegments).toBeGreaterThan(0);
    expect((await reopened.search('펜션 예약금', { embedder: new HashEmbedder() })).mode).toBe('hybrid');
    expect(() => EncryptedFileStore.open(path, 'wrong passphrase!!')).toThrow('복호화');
  });
});
