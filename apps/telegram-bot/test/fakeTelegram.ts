import type { TgUpdate } from '../src/api';

/** 공식 Bot API 응답 형식을 흉내 내는 가짜 서버 (fetch 대체). 실제 네트워크를 쓰지 않는다. */
export class FakeTelegram {
  readonly token = '123456:TEST_token_abcdefghijklmnopqrstuvwxyz';
  updates: TgUpdate[] = [];
  sent: { chat_id: number; text: string }[] = [];
  calls: string[] = [];
  members = new Map<string, string>(); // `${chat}:${user}` → status
  files = new Map<string, { path: string; data: Uint8Array }>();
  /** 다음 호출에 돌려줄 오류(메서드별) */
  failures = new Map<string, { error_code: number; description: string; parameters?: { retry_after?: number } }[]>();
  private nextUpdate = 1;

  push(u: Omit<TgUpdate, 'update_id'>) {
    this.updates.push({ update_id: this.nextUpdate++, ...u } as TgUpdate);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const file = /\/file\/bot[^/]+\/(.+)$/.exec(url);
    if (file) {
      const f = [...this.files.values()].find((x) => x.path === file[1]);
      return f ? new Response(new Blob([f.data as Uint8Array<ArrayBuffer>])) : new Response('not found', { status: 404 });
    }
    const m = /\/bot([^/]+)\/(\w+)$/.exec(url)!;
    if (m[1] !== this.token) return json({ ok: false, error_code: 401, description: 'Unauthorized' }, 401);
    const method = m[2]!;
    this.calls.push(method);
    const q = this.failures.get(method);
    if (q?.length) {
      const err = q.shift()!;
      return json({ ok: false, ...err }, err.error_code);
    }
    const p = JSON.parse(String(init?.body ?? '{}'));
    switch (method) {
      case 'getMe':
        return ok({ id: 999, is_bot: true, first_name: 'Recall', username: 'recall_test_bot' });
      case 'deleteWebhook':
      case 'setMyCommands':
        return ok(true);
      case 'getUpdates': {
        this.updates = this.updates.filter((u) => u.update_id >= p.offset);
        return ok(this.updates.slice(0, 100));
      }
      case 'sendMessage':
        this.sent.push({ chat_id: p.chat_id, text: p.text });
        if (p.text.length > 4096) return json({ ok: false, error_code: 400, description: 'message is too long' }, 400);
        return ok({ message_id: 1, date: 0, chat: { id: p.chat_id, type: 'private' } });
      case 'getChatMember':
        return ok({ status: this.members.get(`${p.chat_id}:${p.user_id}`) ?? 'member' });
      case 'getFile': {
        const f = this.files.get(p.file_id);
        return f ? ok({ file_id: p.file_id, file_path: f.path, file_size: f.data.byteLength }) : json({ ok: false, error_code: 400, description: 'file not found' }, 400);
      }
      default:
        return json({ ok: false, error_code: 404, description: 'Not Found' }, 404);
    }
  };

  lastTo(chatId: number) {
    return [...this.sent].reverse().find((s) => s.chat_id === chatId)?.text ?? '';
  }
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const ok = (result: unknown) => json({ ok: true, result });
