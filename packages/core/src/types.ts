/**
 * Recall 내부 데이터 모델 (제안서 6장).
 * ID는 UUID 대신 내용 기반 결정적 해시를 사용한다 — 같은 아카이브를 다시 가져와도
 * 같은 ID가 나오므로 중복 제거·병합(10.4, 10.7)이 단순해진다.
 */

export type Platform = 'kakaotalk' | 'instagram' | 'telegram' | 'slack';

export type MessageType = 'text' | 'photo' | 'video' | 'audio' | 'file' | 'link' | 'system';

/** 파서가 내놓는 플랫폼 독립 중간 형식 */
export interface ParsedMessage {
  sender: string;
  /** epoch ms (로컬 시간 기준으로 해석) */
  sentAt: number;
  text: string;
  type: MessageType;
  originalId?: string;
  attachment?: string;
}

export interface ParsedConversation {
  platform: Platform;
  title: string;
  participants: string[];
  /** 시간순으로 정렬된 메시지 */
  messages: ParsedMessage[];
  sourceFile: string;
  /** 플랫폼이 주는 안정적인 대화 식별자(예: Telegram chat id). 있으면 제목 대신 대화 ID에 쓴다 */
  externalId?: string;
}

export type ImportStatus =
  | 'EMPTY'
  | 'VALIDATING'
  | 'PARSING'
  | 'INDEXING'
  | 'READY'
  | 'ERROR'
  | 'DELETED';

export interface DataSource {
  id: string;
  platform: Platform | 'mixed';
  archiveName: string;
  importedAt: number;
  importStatus: ImportStatus;
  messageCount: number;
  duplicateCount: number;
  conversationIds: string[];
  error?: string;
}

export interface Conversation {
  id: string;
  platform: Platform;
  title: string;
  participantIds: string[];
  sourceIds: string[];
  firstMessageAt: number;
  lastMessageAt: number;
  messageCount: number;
  lastImportedAt: number;
}

export interface Participant {
  id: string;
  platform: Platform;
  displayName: string;
  platformIdentifier: string | null;
  userDefinedAlias: string | null;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  type: MessageType;
  sentAt: number;
  /** 같은 sentAt 안에서의 순서 (분 단위 타임스탬프의 순서 보존용) */
  ordinal: number;
  attachment: string | null;
  originalId: string | null;
  contentHash: string;
  sourceIds: string[];
}

export type IndexingStatus = 'pending' | 'embedded' | 'keyword_only';

export interface ConversationSegment {
  id: string;
  conversationId: string;
  messageIds: string[];
  combinedText: string;
  startTimestamp: number;
  endTimestamp: number;
  participantIds: string[];
  embedding: Float32Array | null;
  embeddingModel: string | null;
  detectedTopics: string[];
  indexingStatus: IndexingStatus;
}

export interface Bookmark {
  id: string;
  messageId: string | null;
  segmentId: string | null;
  conversationId: string;
  folderName: string;
  personalNote: string | null;
  createdAt: number;
}

export interface SearchFilters {
  platforms?: Platform[];
  participantIds?: string[];
  conversationIds?: string[];
  from?: number;
  to?: number;
}
