import type { ConversationSegment, Message, Participant } from './types';
import { id } from './text';

/**
 * 맥락 단위 분할(4.4, 6.6). 같은 대화에서
 *  - 메시지 사이 간격이 gapMinutes 를 넘으면 새 세그먼트,
 *  - 세그먼트가 maxMessages 에 도달하면 새 세그먼트.
 * 시스템 메시지는 검색 텍스트에서 제외하지만 뷰어에서는 그대로 보인다.
 */
export interface SegmentOptions {
  gapMinutes?: number;
  maxMessages?: number;
}

export function segmentConversation(
  conversationId: string,
  messages: Message[],
  participants: Map<string, Participant>,
  opts: SegmentOptions = {},
): ConversationSegment[] {
  const gap = (opts.gapMinutes ?? 45) * 60_000;
  const max = opts.maxMessages ?? 12;
  const usable = messages.filter((m) => m.type !== 'system' && m.text.trim().length > 0);
  const groups: Message[][] = [];
  let cur: Message[] = [];
  for (const m of usable) {
    const prev = cur[cur.length - 1];
    if (prev && (m.sentAt - prev.sentAt > gap || cur.length >= max)) {
      groups.push(cur);
      cur = [];
    }
    cur.push(m);
  }
  if (cur.length) groups.push(cur);

  return groups.map((g) => {
    const name = (pid: string) => participants.get(pid)?.displayName ?? '알 수 없음';
    const combinedText = g.map((m) => `${name(m.senderId)}: ${m.text}`).join('\n');
    return {
      // 내용 해시를 포함 → 메시지가 수정되면 새 세그먼트가 되어 임베딩을 다시 만든다
      id: id('seg', conversationId, g[0]!.id, g.length, combinedText),
      conversationId,
      messageIds: g.map((m) => m.id),
      combinedText,
      startTimestamp: g[0]!.sentAt,
      endTimestamp: g[g.length - 1]!.sentAt,
      participantIds: [...new Set(g.map((m) => m.senderId))],
      embedding: null,
      embeddingModel: null,
      detectedTopics: [],
      indexingStatus: 'pending',
    };
  });
}
