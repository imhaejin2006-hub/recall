import type { MessageType, ParsedConversation, ParsedMessage } from '../types';
import { nfc } from '../text';

/**
 * Telegram Desktop "채팅 기록 내보내기"(Export chat history → JSON) 파서.
 * - 대화 하나:  { name, type, id, messages: [...] }
 * - 전체 내보내기: { chats: { list: [ {name, type, id, messages}, ... ] } }
 * 메시지 text 는 문자열 또는 [문자열 | {type, text}] 배열(서식 조각)이다.
 */

type TgText = string | (string | { type?: string; text?: string })[];

interface TgExportMessage {
  id: number;
  type: 'message' | 'service' | string;
  date?: string;
  date_unixtime?: string;
  from?: string | null;
  from_id?: string;
  text?: TgText;
  photo?: string;
  file?: string;
  media_type?: string;
  sticker_emoji?: string;
}

interface TgExportChat {
  name?: string | null;
  type?: string;
  id?: number;
  messages: TgExportMessage[];
}

const isChat = (o: unknown): o is TgExportChat =>
  typeof o === 'object' && o !== null && Array.isArray((o as TgExportChat).messages) && 'type' in (o as object) && 'id' in (o as object);

export function looksLikeTelegramExport(obj: unknown): boolean {
  if (isChat(obj)) return true;
  const list = (obj as { chats?: { list?: unknown[] } } | null)?.chats?.list;
  return Array.isArray(list) && list.some(isChat);
}

/** 서식 조각 배열을 평문으로 합친다 */
export function telegramText(t: TgText | undefined): string {
  if (t === undefined) return '';
  if (typeof t === 'string') return t;
  return t.map((p) => (typeof p === 'string' ? p : (p.text ?? ''))).join('');
}

/**
 * 내보내기 파일과 Bot API 의 chat id 표기를 맞춘다.
 * Bot API 슈퍼그룹 -1001234567890 ↔ 내보내기 1234567890, 기본 그룹 -123 ↔ 123, 개인 채팅은 동일.
 */
export function telegramChatKey(id: number | string, source: 'bot' | 'export'): string {
  const s = String(id);
  if (source === 'export') return s.replace(/^-/, '');
  if (s.startsWith('-100') && s.length > 13) return s.slice(4);
  return s.replace(/^-/, '');
}

function mediaType(m: TgExportMessage): { type: MessageType; attachment?: string } {
  if (m.photo) return { type: 'photo', attachment: m.photo };
  switch (m.media_type) {
    case 'video_file':
    case 'video_message':
    case 'animation':
      return { type: 'video', attachment: m.file };
    case 'voice_message':
    case 'audio_file':
      return { type: 'audio', attachment: m.file };
    case 'sticker':
      return { type: 'photo', attachment: m.file };
  }
  if (m.file) return { type: 'file', attachment: m.file };
  return { type: 'text' };
}

function chatToConversation(chat: TgExportChat, sourceFile: string): ParsedConversation {
  const messages: ParsedMessage[] = [];
  for (const m of chat.messages) {
    if (m.type !== 'message') continue; // 입장·핀 고정 같은 서비스 메시지 제외
    const sentAt = m.date_unixtime ? Number(m.date_unixtime) * 1000 : m.date ? new Date(m.date).getTime() : NaN;
    if (!Number.isFinite(sentAt)) continue;
    const { type, attachment } = mediaType(m);
    let text = nfc(telegramText(m.text));
    if (!text && m.sticker_emoji) text = m.sticker_emoji;
    if (!text && type === 'text') continue;
    messages.push({
      sender: nfc(m.from ?? '알 수 없음'),
      sentAt,
      text,
      type,
      attachment,
      originalId: String(m.id),
    });
  }
  messages.sort((a, b) => a.sentAt - b.sentAt);
  const title = nfc(chat.name ?? 'Telegram 대화');
  return {
    platform: 'telegram',
    title,
    participants: [...new Set(messages.map((m) => m.sender))],
    messages,
    sourceFile,
    externalId: chat.id !== undefined ? telegramChatKey(chat.id, 'export') : undefined,
  };
}

export function parseTelegramExport(obj: unknown, sourceFile: string): ParsedConversation[] {
  if (isChat(obj)) return [chatToConversation(obj, sourceFile)];
  const list = (obj as { chats: { list: unknown[] } }).chats.list.filter(isChat);
  return list.map((c) => chatToConversation(c, sourceFile));
}
