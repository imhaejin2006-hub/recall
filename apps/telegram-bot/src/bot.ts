import {
  conversationId,
  telegramChatKey,
  type Embedder,
  type ParsedConversation,
  type RecallService,
  type RecordStore,
  type ResultWithContext,
} from '@recall/core';
import { TelegramError, type TelegramApi, type TgChatMemberUpdated, type TgMessage, type TgUpdate, type TgUser } from './api';
import { chunk, esc, formatContext, formatSearch } from './format';

/**
 * Recall Telegram 봇 (제안서 Phase 2 개념 증명, 4.2.1 / 7.2.1).
 *
 * 동의·최소화 원칙
 *  - 그룹 기록은 기본 꺼짐. 그룹 관리자가 /record on 을 해야 그 시점 이후 메시지만 저장한다(Bot API는 과거 기록을 주지 않는다).
 *  - 켜질 때 그룹 전체에 공지한다. /record off, /forget 으로 언제든 중단·삭제.
 *  - 저장하는 것: 대화방 이름, 보낸 사람 표시 이름, 텍스트(사진 캡션 포함), 시각, 메시지 번호. 사용자 ID·파일·다른 봇 메시지는 저장하지 않는다.
 *  - 검색은 봇 운영자(RECALL_OWNER_ID) 한 명만, 봇과의 개인 채팅에서만 할 수 있다. 그룹에 결과를 보여주지 않는다.
 *  - 과거 기록은 운영자가 Telegram Desktop 공식 내보내기(result.json)를 개인 채팅으로 보내 가져온다.
 */

export interface ChatSetting {
  id: string; // `tgchat:${chatId}`
  chatId: number;
  title: string;
  recording: boolean;
  changedBy: number | null;
  changedAt: number;
}

export interface BotDeps {
  api: TelegramApi;
  service: RecallService;
  store: RecordStore & { flush?: () => Promise<void> };
  ownerId: number | null;
  embedder?: Embedder | null;
  log?: (...args: unknown[]) => void;
  /** 진단용 활동 기록 — 메시지 내용은 넣지 않는다 */
  info?: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const GROUP_TYPES = new Set(['group', 'supergroup']);
const ADMIN = new Set(['creator', 'administrator']);
const MAX_IMPORT_BYTES = 20 * 1024 * 1024; // Bot API getFile 한도

export const PRIVATE_COMMANDS = [
  { command: 'search', description: '기억나는 대화를 문장으로 검색' },
  { command: 'status', description: '저장된 대화와 기록 중인 그룹' },
  { command: 'chats', description: '저장된 대화 목록과 삭제' },
  { command: 'whoami', description: '내 Telegram ID 확인' },
  { command: 'privacy', description: '무엇을 저장하고 어떻게 지우는지' },
  { command: 'help', description: '사용법' },
];
export const GROUP_COMMANDS = [
  { command: 'record', description: '(관리자) 이 그룹 기록 켜기/끄기: /record on|off' },
  { command: 'forget', description: '(관리자) 이 그룹의 저장된 기록 삭제' },
  { command: 'privacy', description: '무엇을 저장하고 어떻게 지우는지' },
];

const HELP = [
  '<b>Recall 봇</b> — 기억나는 대로 대화를 찾아드려요. 정확한 단어 대신 상황을 설명해 보세요.',
  '',
  '• 그냥 문장을 보내거나 <code>/search 여행 숙소 비용으로 의견이 갈렸던 대화</code>',
  '• 결과 아래 <code>/context_1</code> 로 앞뒤 대화 보기',
  '• Telegram Desktop → 채팅방 ⋮ → <i>채팅 기록 내보내기</i> → JSON 으로 만든 <code>result.json</code> 을 여기로 보내면 과거 대화도 검색돼요 (20MB 이하)',
  '• 그룹에 봇을 넣고 관리자가 <code>/record on</code> 하면 그때부터 새 메시지가 기록돼요',
  '• /status · /chats · /privacy',
].join('\n');

const INTRO =
  '안녕하세요, Recall 봇이에요. <b>지금은 아무것도 기록하지 않아요.</b>\n관리자가 <code>/record on</code> 하면 그 뒤 메시지를 봇 운영자의 기기에 암호화해 저장하고, 운영자 개인 검색에만 써요. 자세히: /privacy';

const PRIVACY = [
  '<b>Recall 봇 개인정보 안내</b>',
  '• 저장 위치: 봇 운영자의 컴퓨터 한 곳, 암호화(AES-256-GCM)된 파일. 외부 서버·외부 AI로 보내지 않아요.',
  '• 저장 항목: 대화방 이름, 보낸 사람 표시 이름, 메시지 텍스트·사진 설명, 보낸 시각. 사용자 ID·사진·파일은 저장하지 않아요.',
  '• 그룹은 관리자가 /record on 한 뒤의 메시지만 기록해요. 그 전 대화는 읽을 수 없어요.',
  '• 목적: 운영자 개인의 대화 검색. 데이터셋 구축이나 AI 모델 학습에 쓰지 않아요.',
  '• 중단·삭제: 관리자 /record off(중단), /forget(이 그룹 기록 삭제). 개별 삭제 요청은 운영자에게 연락하세요.',
].join('\n');

export class RecallTelegramBot {
  private offset = 0;
  private me: TgUser | null = null;
  private lastResults: ResultWithContext[] = [];
  private readonly log: (...a: unknown[]) => void;
  private readonly info: (line: string) => void;
  private readonly now: () => number;

  constructor(private readonly d: BotDeps) {
    this.log = d.log ?? (() => {});
    this.info = d.info ?? (() => {});
    this.now = d.now ?? Date.now;
  }

  get username() {
    return this.me?.username ?? '';
  }

  async init() {
    this.me = await this.d.api.getMe();
    await this.d.api.deleteWebhook(); // long polling 과 webhook 은 함께 쓸 수 없다(409 방지)
    await this.d.api.setMyCommands(PRIVATE_COMMANDS, { type: 'all_private_chats' });
    await this.d.api.setMyCommands(GROUP_COMMANDS, { type: 'all_group_chats' });
    return this.me;
  }

  /** getUpdates 한 번. 처리한 업데이트 수를 돌려준다. */
  async pollOnce(timeoutSec = 30): Promise<number> {
    const updates = await this.d.api.getUpdates(this.offset, timeoutSec);
    for (const u of updates) {
      try {
        await this.handleUpdate(u);
      } catch (e) {
        if (e instanceof TelegramError && e.fatal) throw e;
        this.log('업데이트 처리 실패', u.update_id, (e as Error).message);
      }
      this.offset = u.update_id + 1;
    }
    await this.d.store.flush?.();
    return updates.length;
  }

  async run(signal?: AbortSignal) {
    const sleep = this.d.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    let failures = 0;
    while (!signal?.aborted) {
      try {
        await this.pollOnce();
        failures = 0;
      } catch (e) {
        if (e instanceof TelegramError && e.fatal) throw e;
        failures++;
        this.log('폴링 오류, 재시도', (e as Error).message);
        await sleep(Math.min(60_000, 2000 * 2 ** failures));
      }
    }
    await this.d.store.flush?.();
  }

  // ---------------------------------------------------------------- 라우팅

  async handleUpdate(u: TgUpdate) {
    const kind = u.my_chat_member ? 'my_chat_member' : u.edited_message ? 'edited_message' : u.message ? 'message' : 'other';
    const chatType = (u.my_chat_member?.chat ?? u.message?.chat ?? u.edited_message?.chat)?.type ?? '-';
    this.info(`[수신] ${kind} · ${chatType}`);
    if (u.my_chat_member) return this.onMembership(u.my_chat_member);
    const msg = u.message ?? u.edited_message;
    if (!msg || !msg.from || msg.from.is_bot || msg.via_bot) return;
    if (msg.chat.type === 'private') return u.message ? this.onPrivate(msg) : undefined;
    if (GROUP_TYPES.has(msg.chat.type)) return this.onGroup(msg);
  }

  private parseCommand(text: string | undefined): { cmd: string; arg: string } | null {
    if (!text?.startsWith('/')) return null;
    const m = /^\/([a-zA-Z0-9_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/.exec(text.trim());
    if (!m) return null;
    if (m[2] && this.me?.username && m[2].toLowerCase() !== this.me.username.toLowerCase()) return null; // 다른 봇 대상 명령
    return { cmd: m[1]!.toLowerCase(), arg: (m[3] ?? '').trim() };
  }

  private async reply(chatId: number, html: string, replyTo?: number) {
    for (const [i, part] of chunk(html).entries()) {
      await this.d.api.sendMessage(chatId, part, i === 0 && replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {});
    }
  }

  // ---------------------------------------------------------------- 그룹

  private settingId(chatId: number) {
    return `tgchat:${chatId}`;
  }

  async chatSetting(chatId: number): Promise<ChatSetting | undefined> {
    return this.d.store.get<ChatSetting>('meta', this.settingId(chatId));
  }

  private async saveSetting(s: ChatSetting) {
    await this.d.store.putMany('meta', [s]);
  }

  private async onMembership(ev: TgChatMemberUpdated) {
    if (!GROUP_TYPES.has(ev.chat.type)) return;
    const joined = ['member', 'administrator'].includes(ev.new_chat_member.status) && !['member', 'administrator'].includes(ev.old_chat_member.status);
    if (joined) {
      await this.saveSetting({
        id: this.settingId(ev.chat.id),
        chatId: ev.chat.id,
        title: ev.chat.title ?? '그룹',
        recording: false,
        changedBy: ev.from.id,
        changedAt: this.now(),
      });
      this.info(`[그룹] 봇이 그룹에 추가됨 · 기록 꺼짐`);
      await this.reply(ev.chat.id, INTRO);
    }
  }

  private async isAdmin(chatId: number, userId: number) {
    const m = await this.d.api.getChatMember(chatId, userId);
    return ADMIN.has(m.status);
  }

  private async onGroup(msg: TgMessage) {
    const chatId = msg.chat.id;
    if (msg.group_chat_created || msg.supergroup_chat_created || msg.new_chat_members?.some((u) => u.id === this.me?.id)) {
      if (!(await this.chatSetting(chatId))) {
        this.info(`[그룹] 봇이 그룹에 추가됨 · 기록 꺼짐`);
        await this.saveSetting({ id: this.settingId(chatId), chatId, title: msg.chat.title ?? '그룹', recording: false, changedBy: msg.from!.id, changedAt: this.now() });
        await this.reply(chatId, INTRO);
      }
      return;
    }
    const command = this.parseCommand(msg.text);
    if (command) {
      switch (command.cmd) {
        case 'record':
          return this.cmdRecord(msg, command.arg);
        case 'forget':
          return this.cmdForgetGroup(msg);
        case 'privacy':
          return this.reply(chatId, PRIVACY);
        case 'search':
        case 'help':
        case 'start':
          return this.reply(chatId, `검색 결과는 그룹에 보여주지 않아요. 봇 운영자는 @${esc(this.username)} 와의 개인 채팅에서 검색해요. 기록 설정은 /record, 안내는 /privacy`, msg.message_id);
        default:
          return; // 다른 명령은 기록하지도 응답하지도 않음
      }
    }
    if (msg.text?.startsWith('/')) return; // 다른 봇 대상 명령도 대화 내용이 아니므로 저장하지 않음
    const setting = await this.chatSetting(chatId);
    if (!setting?.recording) {
      this.info(`[그룹] 메시지 수신 · 기록 꺼짐 → 저장 안 함`);
      return;
    }
    if (setting.title !== msg.chat.title && msg.chat.title) await this.saveSetting({ ...setting, title: msg.chat.title });
    const r = await this.ingest(msg);
    this.info(`[그룹] 메시지 ${r?.edited ? '수정 반영' : r?.added ? '저장' : '건너뜀(내용 없음/중복)'}`);
  }

  private async cmdRecord(msg: TgMessage, arg: string) {
    const chatId = msg.chat.id;
    const current = await this.chatSetting(chatId);
    const want = arg.toLowerCase();
    if (want !== 'on' && want !== 'off') {
      return this.reply(chatId, `현재 기록: <b>${current?.recording ? '켜짐' : '꺼짐'}</b>. 관리자는 <code>/record on</code> 또는 <code>/record off</code>`, msg.message_id);
    }
    if (!(await this.isAdmin(chatId, msg.from!.id))) {
      this.info(`[그룹] /record ${want} 거절 (관리자 아님)`);
      return this.reply(chatId, '그룹 관리자만 기록 설정을 바꿀 수 있어요.', msg.message_id);
    }
    const on = want === 'on';
    this.info(`[그룹] /record ${want} (관리자)`);
    await this.saveSetting({
      id: this.settingId(chatId),
      chatId,
      title: msg.chat.title ?? current?.title ?? '그룹',
      recording: on,
      changedBy: msg.from!.id,
      changedAt: this.now(),
    });
    if (on) {
      await this.reply(
        chatId,
        '📌 <b>기록을 시작해요.</b> 지금부터 이 그룹의 새 메시지(텍스트·사진 설명)를 봇 운영자의 기기에 암호화해 저장하고, 운영자 개인 대화 검색에만 써요. 이전 대화는 읽을 수 없어요.\n중단: 관리자 <code>/record off</code> · 삭제: <code>/forget</code> · 안내: /privacy',
      );
    } else {
      await this.reply(chatId, '⏸ 기록을 멈췄어요. 이미 저장된 기록을 지우려면 관리자가 <code>/forget</code> 하세요.');
    }
  }

  private async cmdForgetGroup(msg: TgMessage) {
    const chatId = msg.chat.id;
    if (!(await this.isAdmin(chatId, msg.from!.id))) return this.reply(chatId, '그룹 관리자만 기록을 삭제할 수 있어요.', msg.message_id);
    const convId = conversationId('telegram', `#${telegramChatKey(chatId, 'bot')}`);
    const existed = !!(await this.d.service.getConversation(convId));
    if (existed) await this.d.service.deleteConversation(convId);
    const s = await this.chatSetting(chatId);
    if (s) await this.saveSetting({ ...s, recording: false, changedBy: msg.from!.id, changedAt: this.now() });
    await this.reply(chatId, existed ? '🗑 이 그룹의 저장된 기록과 검색 색인을 삭제했고, 기록도 껐어요.' : '이 그룹의 저장된 기록이 없어요. 기록은 꺼져 있어요.');
  }

  private displayName(u: TgUser) {
    return [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || '알 수 없음';
  }

  /** 최소 항목만 정규화해 저장 (사용자 ID·파일은 저장하지 않음) */
  async ingest(msg: TgMessage) {
    const text = (msg.text ?? msg.caption ?? '').trim();
    if (!text) return;
    const pc: ParsedConversation = {
      platform: 'telegram',
      title: msg.chat.title ?? '그룹',
      participants: [this.displayName(msg.from!)],
      externalId: telegramChatKey(msg.chat.id, 'bot'),
      sourceFile: 'telegram-bot',
      messages: [
        {
          sender: this.displayName(msg.from!),
          sentAt: msg.date * 1000,
          text,
          type: msg.photo ? 'photo' : 'text',
          originalId: String(msg.message_id),
        },
      ],
    };
    return this.d.service.appendLive(pc, {
      sourceId: `src_telegram_live_${telegramChatKey(msg.chat.id, 'bot')}`,
      archiveName: `Telegram 봇 기록 · ${msg.chat.title ?? ''}`.trim(),
      embedder: this.d.embedder,
    });
  }

  // ---------------------------------------------------------------- 개인 채팅

  private async onPrivate(msg: TgMessage) {
    const chatId = msg.chat.id;
    const command = this.parseCommand(msg.text);
    const cmd = command?.cmd;
    if (cmd === 'whoami') return this.reply(chatId, `당신의 Telegram ID: <code>${msg.from!.id}</code>`);
    if (cmd === 'privacy') return this.reply(chatId, PRIVACY);

    if (this.d.ownerId === null || msg.from!.id !== this.d.ownerId) {
      const hint =
        this.d.ownerId === null
          ? `\n운영자라면 <code>RECALL_OWNER_ID=${msg.from!.id}</code> 로 설정하고 봇을 다시 실행하세요.`
          : '';
      return this.reply(chatId, `이 봇의 검색은 운영자 전용이에요.${hint}`);
    }

    if (msg.document) return this.importDocument(msg);
    if (!command) return msg.text ? this.search(chatId, msg.text) : undefined;

    const ctx = /^context_(\d+)$/.exec(cmd!);
    if (ctx) return this.context(chatId, Number(ctx[1]));
    const forgetChat = /^forget_chat_(\d+)$/.exec(cmd!);
    if (forgetChat) return this.forgetChat(chatId, Number(forgetChat[1]));

    switch (cmd) {
      case 'start':
      case 'help':
        return this.reply(chatId, HELP);
      case 'search':
        return command!.arg ? this.search(chatId, command!.arg) : this.reply(chatId, '예: <code>/search 예약금 돌려주기로 한 대화</code>');
      case 'context':
        return this.context(chatId, Number(command!.arg) || 1);
      case 'status':
        return this.status(chatId);
      case 'chats':
        return this.chats(chatId);
      case 'forget_all':
        if (command!.arg !== '확인') return this.reply(chatId, '모든 저장 기록과 색인을 영구 삭제하려면 <code>/forget_all 확인</code> 을 보내세요. 되돌릴 수 없어요.');
        await this.d.service.deleteAll();
        return this.reply(chatId, '🗑 모든 기록·색인·설정을 삭제했어요. 그룹 기록도 모두 꺼졌어요.');
      default:
        return this.reply(chatId, '모르는 명령이에요. /help');
    }
  }

  private async search(chatId: number, query: string) {
    const res = await this.d.service.search(query, { embedder: this.d.embedder, limit: 5 });
    this.lastResults = res.results;
    this.info(`[개인] 검색 · ${res.mode} · 결과 ${res.results.length}개`);
    const people = await this.d.service.getParticipants();
    await this.reply(chatId, formatSearch(query, res, people));
  }

  private async context(chatId: number, rank: number) {
    const r = this.lastResults[rank - 1];
    if (!r) return this.reply(chatId, '먼저 검색해 주세요. 결과 번호가 없어요.');
    const all = await this.d.service.getMessages(r.conversation.id);
    const first = all.findIndex((m) => m.id === r.messages[0]?.id);
    const last = all.findIndex((m) => m.id === r.messages[r.messages.length - 1]?.id);
    const window = all.slice(Math.max(0, first - 5), last + 6);
    const people = await this.d.service.getParticipants();
    await this.reply(chatId, `<b>${esc(r.conversation.title)}</b> 앞뒤 대화\n\n${formatContext(window, r.highlightMessageIds, people)}`);
  }

  private async status(chatId: number) {
    const st = await this.d.service.stats();
    const settings = (await this.d.store.getAll<ChatSetting>('meta')).filter((s) => s.id.startsWith('tgchat:'));
    const rec = settings.filter((s) => s.recording).map((s) => `• ${esc(s.title)}`);
    await this.reply(
      chatId,
      [
        `대화 ${st.conversations}개 · 메시지 ${st.messages}개 · 세그먼트 ${st.segments}개`,
        `검색 방식: ${this.d.embedder ? `의미+키워드 (로컬 모델, 의미 색인 ${st.embeddedSegments}/${st.segments})` : '키워드 (RECALL_SEMANTIC=on 이면 의미 검색)'}`,
        `기록 중인 그룹: ${rec.length ? '\n' + rec.join('\n') : '없음'}`,
      ].join('\n'),
    );
  }

  private async chats(chatId: number) {
    const convs = await this.d.service.listConversations();
    if (!convs.length) return this.reply(chatId, '저장된 대화가 없어요.');
    await this.reply(
      chatId,
      convs
        .map((c, i) => `${i + 1}. <b>${esc(c.title)}</b> · ${c.platform} · 메시지 ${c.messageCount}개 — 삭제: /forget_chat_${i + 1}`)
        .join('\n'),
    );
  }

  private async forgetChat(chatId: number, n: number) {
    const conv = (await this.d.service.listConversations())[n - 1];
    if (!conv) return this.reply(chatId, '그 번호의 대화가 없어요. /chats');
    await this.d.service.deleteConversation(conv.id);
    this.lastResults = [];
    await this.reply(chatId, `🗑 "${esc(conv.title)}" 기록과 색인을 삭제했어요.`);
  }

  private async importDocument(msg: TgMessage) {
    const doc = msg.document!;
    const chatId = msg.chat.id;
    const name = doc.file_name ?? 'upload';
    if (!/\.(json|zip)$/i.test(name)) return this.reply(chatId, 'Telegram Desktop 내보내기 <code>result.json</code>(또는 ZIP)만 받을 수 있어요.');
    if ((doc.file_size ?? 0) > MAX_IMPORT_BYTES) return this.reply(chatId, '20MB 넘는 파일은 Bot API로 받을 수 없어요. 대화를 나눠 내보내 주세요.');
    const f = await this.d.api.getFile(doc.file_id);
    if (!f.file_path) return this.reply(chatId, '파일을 내려받지 못했어요.');
    const data = await this.d.api.downloadFile(f.file_path);
    const r = await this.d.service.importFiles([{ name, data }], { embedder: this.d.embedder, archiveName: name });
    if (r.source.importStatus !== 'READY') return this.reply(chatId, `가져오지 못했어요.\n${esc(r.source.error ?? '')}`);
    await this.reply(
      chatId,
      `✅ 대화 ${r.conversations}개 · 새 메시지 ${r.added}개를 가져왔어요${r.duplicates ? ` (중복 ${r.duplicates}개 건너뜀)` : ''}. 이제 문장으로 검색해 보세요.`,
    );
  }
}
