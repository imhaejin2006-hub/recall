import { parse as parseHtml, type HTMLElement } from 'node-html-parser';
import type { MessageType, ParsedConversation, ParsedMessage } from '../types';
import { fixMojibake, nfc } from '../text';

/**
 * Instagram "내 정보 다운로드" 메시지 파서 (JSON / HTML).
 * 파일 경로 예: your_instagram_activity/messages/inbox/<thread>/message_1.json
 * 두 형식 모두 메시지가 최신순으로 들어 있으므로 시간순으로 뒤집는다.
 */

const clean = (s: string) => nfc(fixMojibake(s));

/** 상대방의 반응/좋아요 알림처럼 대화 내용이 아닌 자동 문구 */
const SYSTEM_PATTERNS = [
  /^liked a message$/i,
  /^reacted .+ to your message$/i,
  /^.+ sent an attachment\.?$/i,
  /^you sent an attachment\.?$/i,
  /^메시지에 공감했습니다\.?$/,
  /님이 메시지에 반응을 남겼습니다/,
];

function systemish(text: string): boolean {
  return SYSTEM_PATTERNS.some((p) => p.test(text.trim()));
}

interface IgJson {
  participants?: { name: string }[];
  messages?: {
    sender_name: string;
    timestamp_ms: number;
    content?: string;
    photos?: { uri: string }[];
    videos?: { uri: string }[];
    audio_files?: { uri: string }[];
    files?: { uri: string }[];
    share?: { link?: string; share_text?: string };
  }[];
  title?: string;
  thread_path?: string;
}

export function looksLikeInstagramJson(obj: unknown): obj is IgJson {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    Array.isArray((obj as IgJson).participants) &&
    Array.isArray((obj as IgJson).messages)
  );
}

export function parseInstagramJson(raw: string, sourceFile: string): ParsedConversation {
  const data = JSON.parse(raw) as unknown;
  if (!looksLikeInstagramJson(data)) throw new Error('Instagram 메시지 JSON 형식이 아닙니다.');
  const participants = (data.participants ?? []).map((p) => clean(p.name));
  const messages: ParsedMessage[] = [];
  for (const m of data.messages ?? []) {
    if (typeof m.timestamp_ms !== 'number' || typeof m.sender_name !== 'string') continue;
    let type: MessageType = 'text';
    let text = m.content ? clean(m.content) : '';
    let attachment: string | undefined;
    if (m.photos?.length) [type, attachment] = ['photo', m.photos[0]!.uri];
    else if (m.videos?.length) [type, attachment] = ['video', m.videos[0]!.uri];
    else if (m.audio_files?.length) [type, attachment] = ['audio', m.audio_files[0]!.uri];
    else if (m.files?.length) [type, attachment] = ['file', m.files[0]!.uri];
    else if (m.share?.link) {
      type = 'link';
      attachment = m.share.link;
      if (!text) text = m.share.share_text ? clean(m.share.share_text) : m.share.link;
    }
    if (type === 'text' && (!text || systemish(text))) {
      if (!text) continue;
      type = 'system';
    }
    messages.push({ sender: clean(m.sender_name), sentAt: m.timestamp_ms, text, type, attachment });
  }
  messages.sort((a, b) => a.sentAt - b.sentAt);
  const title = data.title ? clean(data.title) : participants.join(', ');
  return { platform: 'instagram', title, participants, messages, sourceFile };
}

// ---------- HTML ----------

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};
const EN_DATE = /^([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)$/i;
const KO_DATE = /^(\d{4})년 (\d{1,2})월 (\d{1,2})일 (오전|오후) (\d{1,2}):(\d{2})/;

export function parseIgDate(s: string): number | null {
  const t = s.trim();
  let m = EN_DATE.exec(t);
  if (m) {
    const mon = MONTHS[m[1]!.toLowerCase()];
    if (mon === undefined) return null;
    let h = +m[4]! % 12;
    if (m[6]!.toLowerCase() === 'pm') h += 12;
    return new Date(+m[3]!, mon, +m[2]!, h, +m[5]!).getTime();
  }
  m = KO_DATE.exec(t);
  if (m) {
    let h = +m[5]! % 12;
    if (m[4] === '오후') h += 12;
    return new Date(+m[1]!, +m[2]! - 1, +m[3]!, h, +m[6]!).getTime();
  }
  return null;
}

export function looksLikeInstagramHtml(raw: string): boolean {
  return /<h2[\s>]/i.test(raw) && (/_a6-g|uiBoxWhite/.test(raw) || /Participants:|참여자:/.test(raw));
}

/**
 * HTML은 브라우저에 렌더링하지 않고 정적 파서로 텍스트만 추출한다(스크립트 실행 없음, 11.3).
 * 메시지 블록 = <h2>보낸 사람</h2> 다음 형제 요소들 중 마지막이 날짜인 블록.
 */
export function parseInstagramHtml(raw: string, sourceFile: string): ParsedConversation {
  const root = parseHtml(raw, { blockTextElements: { script: false, style: false, noscript: false } });
  root.querySelectorAll('script,style,noscript,iframe,object,embed').forEach((n) => n.remove());

  const messages: ParsedMessage[] = [];
  for (const h2 of root.querySelectorAll('h2')) {
    const block = h2.parentNode as HTMLElement | null;
    if (!block) continue;
    const kids = block.childNodes.filter((n): n is HTMLElement => n.nodeType === 1 && n !== h2);
    if (kids.length === 0) continue;
    const dateEl = kids[kids.length - 1]!;
    const sentAt = parseIgDate(dateEl.text);
    if (sentAt === null) continue;
    const body = kids.slice(0, -1);
    const text = clean(
      body
        .map((k) => k.structuredText)
        .join('\n')
        .replace(/\n{2,}/g, '\n')
        .trim(),
    );
    let type: MessageType = 'text';
    let attachment: string | undefined;
    const img = body.map((k) => k.querySelector('img')).find(Boolean);
    const video = body.map((k) => k.querySelector('video')).find(Boolean);
    const link = body.map((k) => k.querySelector('a')).find(Boolean);
    if (img) [type, attachment] = ['photo', img.getAttribute('src') ?? undefined];
    else if (video) [type, attachment] = ['video', video.getAttribute('src') ?? undefined];
    else if (link && text === link.text.trim()) [type, attachment] = ['link', link.getAttribute('href') ?? undefined];
    if (!text && type === 'text') continue;
    if (type === 'text' && systemish(text)) type = 'system';
    messages.push({ sender: clean(h2.text.trim()), sentAt, text, type, attachment });
  }
  messages.sort((a, b) => a.sentAt - b.sentAt);

  const titleText = root.querySelector('title')?.text.trim();
  const partMatch = /(?:Participants|참여자):\s*([^\n<]+)/.exec(root.text);
  const participants = partMatch
    ? partMatch[1]!.split(',').map((s) => clean(s.trim())).filter(Boolean)
    : [...new Set(messages.map((m) => m.sender))];
  const title = titleText ? clean(titleText) : participants.join(', ');
  return { platform: 'instagram', title, participants, messages, sourceFile };
}
