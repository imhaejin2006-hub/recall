import type { Message, Participant, ResultWithContext, SearchWithContext } from '@recall/core';

export const MAX_TEXT = 4096;

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const CONF = { strong: '관련성 높음', partial: '부분적으로만 관련', weak: '관련성 낮음' } as const;

/** Telegram 메시지 한도(4096자)에 맞게 줄 단위로 나눈다 */
export function chunk(text: string, max = MAX_TEXT): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = '';
  for (const line of text.split('\n')) {
    const piece = line.length > max ? line.slice(0, max - 1) + '…' : line;
    if (cur.length + piece.length + 1 > max) {
      out.push(cur);
      cur = '';
    }
    cur += (cur ? '\n' : '') + piece;
  }
  if (cur) out.push(cur);
  return out;
}

function line(m: Message, people: Map<string, Participant>, mark: boolean): string {
  const who = esc(people.get(m.senderId)?.displayName ?? '알 수 없음');
  const body = esc(clip(m.text.replace(/\s*\n\s*/g, ' / '), 220));
  return `${mark ? '▶ ' : '   '}<b>${who}</b> <i>${fmtTime(m.sentAt)}</i>\n${mark ? '<u>' + body + '</u>' : body}`;
}

export function formatResult(r: ResultWithContext, rank: number, people: Map<string, Participant>): string {
  const msgs = r.messages.length > 6 ? focusWindow(r.messages, r.highlightMessageIds, 6) : r.messages;
  return [
    `<b>${rank}. ${esc(r.conversation.title)}</b> · ${fmtTime(r.segment.startTimestamp)} · ${CONF[r.confidence]} (${Math.round(r.score * 100)})`,
    `<i>✦ 자동 생성 설명: ${esc(r.explanation || '관련 근거가 약해요')}</i>`,
    ...msgs.map((m) => line(m, people, r.highlightMessageIds.includes(m.id))),
    `↳ 앞뒤 대화: /context_${rank}`,
  ].join('\n');
}

function focusWindow(msgs: Message[], focus: string[], n: number): Message[] {
  const i = Math.max(0, msgs.findIndex((m) => m.id === focus[0]));
  const start = Math.max(0, Math.min(i - Math.floor(n / 2), msgs.length - n));
  return msgs.slice(start, start + n);
}

export function formatSearch(query: string, res: SearchWithContext, people: Map<string, Participant>, top = 3): string {
  const mode = res.mode === 'hybrid' ? '의미+키워드 검색' : '키워드 검색';
  const head = `🔎 <b>${esc(clip(query, 80))}</b> — ${mode}`;
  if (!res.results.length) return `${head}\n\n찾은 대화가 없어요. 누구와, 언제쯤, 어떤 상황이었는지 다르게 설명해 보세요.`;
  const notes: string[] = [];
  if (res.insufficientQuery) notes.push('⚠️ 검색어가 짧아 정확하지 않을 수 있어요.');
  return [head, ...notes, '', ...res.results.slice(0, top).map((r, i) => formatResult(r, i + 1, people)).join('\n\n').split('\n'), '', '<i>가져온·기록된 메시지 안에서만 찾아요.</i>'].join('\n');
}

export function formatContext(messages: Message[], centerIds: string[], people: Map<string, Participant>): string {
  return messages.map((m) => line(m, people, centerIds.includes(m.id))).join('\n');
}
