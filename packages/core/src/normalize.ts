import type { Conversation, Message, ParsedConversation, Participant, Platform } from './types';
import { hash, id, nfc } from './text';

/**
 * 파서 출력 → 내부 스키마(6장) 정규화.
 * - 참여자 ID는 (플랫폼, 표시 이름) 기준. 다른 플랫폼의 같은 이름을 같은 사람으로 가정하지 않는다(4.5).
 * - 메시지 ID = (대화, 보낸 사람, 시각, 내용) 해시 + 같은 해시의 n번째 등장.
 *   → 같은 아카이브를 다시 가져오면 같은 ID(중복 제거), 같은 분에 "ㅋㅋ"를 두 번 보낸 것은 서로 다른 ID(정상 반복 보존, 10.7).
 */

export function conversationId(platform: Platform, title: string): string {
  return id('conv', platform, nfc(title).trim().toLowerCase());
}

export function participantId(platform: Platform, displayName: string): string {
  return id('p', platform, nfc(displayName).trim());
}

export interface NormalizedConversation {
  conversation: Conversation;
  participants: Participant[];
  messages: Message[];
}

export function normalizeConversation(
  parsed: ParsedConversation,
  sourceId: string,
  importedAt: number,
): NormalizedConversation {
  const convId = conversationId(parsed.platform, parsed.externalId ? `#${parsed.externalId}` : parsed.title);
  const names = new Set([...parsed.participants, ...parsed.messages.map((m) => m.sender)]);
  const participants: Participant[] = [...names].map((name) => ({
    id: participantId(parsed.platform, name),
    platform: parsed.platform,
    displayName: name,
    platformIdentifier: null,
    userDefinedAlias: null,
  }));

  const seen = new Map<string, number>();
  let lastTs = Number.NaN;
  let ordinal = 0;
  const messages: Message[] = parsed.messages.map((m) => {
    const text = nfc(m.text);
    const senderId = participantId(parsed.platform, m.sender);
    const contentHash = hash(`${convId}|${senderId}|${m.sentAt}|${m.type}|${text}`);
    const n = seen.get(contentHash) ?? 0;
    seen.set(contentHash, n + 1);
    ordinal = m.sentAt === lastTs ? ordinal + 1 : 0;
    lastTs = m.sentAt;
    return {
      id: m.originalId ? id('m', convId, 'orig', m.originalId) : `m_${contentHash}_${n}`,
      conversationId: convId,
      senderId,
      text,
      type: m.type,
      sentAt: m.sentAt,
      ordinal,
      attachment: m.attachment ?? null,
      originalId: m.originalId ?? null,
      contentHash,
      sourceIds: [sourceId],
    };
  });

  const conversation: Conversation = {
    id: convId,
    platform: parsed.platform,
    title: parsed.title,
    participantIds: participants.map((p) => p.id),
    sourceIds: [sourceId],
    firstMessageAt: messages[0]?.sentAt ?? 0,
    lastMessageAt: messages[messages.length - 1]?.sentAt ?? 0,
    messageCount: messages.length,
    lastImportedAt: importedAt,
  };
  return { conversation, participants, messages };
}

export function compareMessages(a: Message, b: Message): number {
  return a.sentAt - b.sentAt || a.ordinal - b.ordinal;
}

/** 기존 메시지와 새 메시지를 병합. 같은 ID는 중복으로 세고 출처만 추가한다(10.4, 10.7). */
export function mergeMessages(existing: Message[], incoming: Message[]) {
  const byId = new Map(existing.map((m) => [m.id, m]));
  const added: Message[] = [];
  const touched: Message[] = [];
  let duplicates = 0;
  let edited = 0;
  for (const m of incoming) {
    const prev = byId.get(m.id);
    if (prev) {
      const src = m.sourceIds[0]!;
      let changed = false;
      // 플랫폼 원본 ID가 같은데 내용이 다르면 수정된 메시지 (예: Telegram edited_message)
      if (prev.originalId && prev.originalId === m.originalId && prev.text !== m.text) {
        prev.text = m.text;
        prev.contentHash = m.contentHash;
        prev.type = m.type;
        edited++;
        changed = true;
      } else {
        duplicates++;
      }
      if (!prev.sourceIds.includes(src)) {
        prev.sourceIds = [...prev.sourceIds, src];
        changed = true;
      }
      if (changed) touched.push(prev);
    } else {
      byId.set(m.id, m);
      added.push(m);
    }
  }
  const merged = [...byId.values()].sort(compareMessages);
  return { merged, added, touched, duplicates, edited };
}
