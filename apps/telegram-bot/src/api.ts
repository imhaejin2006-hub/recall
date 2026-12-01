/**
 * 공식 Telegram Bot API 클라이언트 (https://core.telegram.org/bots/api).
 * - 429: 응답의 parameters.retry_after 만큼 기다렸다가 재시도
 * - 5xx·네트워크 오류: 지수 백오프로 재시도
 * - 401/404(잘못되거나 폐기된 토큰), 409(다른 곳에서 같은 봇 실행 중): 치명적 오류로 즉시 중단
 * 토큰은 오류 메시지·로그에 절대 넣지 않는다.
 */

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    readonly description: string,
    readonly retryAfter?: number,
  ) {
    super(`Telegram ${method} 실패 (${code}): ${description}`);
  }
  get fatal() {
    return this.code === 401 || this.code === 404 || this.code === 409;
  }
}

export interface TgUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}
export interface TgChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  first_name?: string;
}
export interface TgMessage {
  message_id: number;
  date: number;
  edit_date?: number;
  chat: TgChat;
  from?: TgUser;
  text?: string;
  caption?: string;
  photo?: unknown[];
  document?: { file_id: string; file_name?: string; file_size?: number; mime_type?: string };
  via_bot?: TgUser;
  new_chat_members?: TgUser[];
  group_chat_created?: boolean;
  supergroup_chat_created?: boolean;
}
export interface TgChatMemberUpdated {
  chat: TgChat;
  from: TgUser;
  new_chat_member: { status: string; user: TgUser };
  old_chat_member: { status: string; user: TgUser };
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  my_chat_member?: TgChatMemberUpdated;
}

export interface ApiOptions {
  token: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class TelegramApi {
  private readonly f: typeof fetch;
  private readonly base: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxRetries: number;

  constructor(private readonly opts: ApiOptions) {
    if (!/^\d+:[\w-]{20,}$/.test(opts.token)) throw new Error('TELEGRAM_BOT_TOKEN 형식이 올바르지 않아요 (BotFather가 준 "숫자:문자열" 형식).');
    this.f = opts.fetch ?? fetch;
    this.base = opts.baseUrl ?? 'https://api.telegram.org';
    this.sleep = opts.sleep ?? defaultSleep;
    this.maxRetries = opts.maxRetries ?? 4;
  }

  async call<T>(method: string, params: Record<string, unknown> = {}, timeoutMs = 60_000): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.f(`${this.base}/bot${this.opts.token}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        if (attempt >= this.maxRetries) throw new TelegramError(method, 0, `네트워크 오류: ${(e as Error).name}`);
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }
      let body: { ok: boolean; result?: T; error_code?: number; description?: string; parameters?: { retry_after?: number } };
      try {
        body = await res.json();
      } catch {
        body = { ok: false, error_code: res.status, description: res.statusText };
      }
      if (body.ok) return body.result as T;
      const code = body.error_code ?? res.status;
      const retryAfter = body.parameters?.retry_after;
      if (code === 429 && attempt < this.maxRetries) {
        await this.sleep((retryAfter ?? 1) * 1000);
        continue;
      }
      if (code >= 500 && attempt < this.maxRetries) {
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new TelegramError(method, code, body.description ?? 'unknown', retryAfter);
    }
  }

  getMe() {
    return this.call<TgUser>('getMe');
  }
  deleteWebhook() {
    return this.call<boolean>('deleteWebhook', { drop_pending_updates: false });
  }
  getUpdates(offset: number, timeout: number) {
    return this.call<TgUpdate[]>(
      'getUpdates',
      { offset, timeout, allowed_updates: ['message', 'edited_message', 'my_chat_member'] },
      (timeout + 15) * 1000,
    );
  }
  sendMessage(chatId: number, text: string, extra: Record<string, unknown> = {}) {
    return this.call<TgMessage>('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    });
  }
  getChatMember(chatId: number, userId: number) {
    return this.call<{ status: string }>('getChatMember', { chat_id: chatId, user_id: userId });
  }
  setMyCommands(commands: { command: string; description: string }[], scope?: Record<string, unknown>) {
    return this.call<boolean>('setMyCommands', { commands, ...(scope ? { scope } : {}) });
  }
  getFile(fileId: string) {
    return this.call<{ file_id: string; file_path?: string; file_size?: number }>('getFile', { file_id: fileId });
  }
  async downloadFile(filePath: string): Promise<Uint8Array> {
    const res = await this.f(`${this.base}/file/bot${this.opts.token}/${filePath}`);
    if (!res.ok) throw new TelegramError('downloadFile', res.status, res.statusText);
    return new Uint8Array(await res.arrayBuffer());
  }
}
