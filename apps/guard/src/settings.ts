/** 보호 설정 (제안서 4.10, 6.9). chrome.storage.local 에만 저장한다. */
export const ACTION_TYPES = ['like', 'follow', 'dm_reaction', 'send_message', 'comment', 'story_open', 'highlight_open'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const ACTION_LABEL: Record<ActionType, string> = {
  like: '좋아요 / 좋아요 취소',
  follow: '팔로우 / 언팔로우',
  dm_reaction: 'DM 반응',
  send_message: '메시지 보내기',
  comment: '댓글 달기',
  story_open: '스토리 열기',
  highlight_open: '하이라이트 열기',
};

export type ProtectionMode = 'strict' | 'confirm';

export interface ProtectionPreference {
  websiteDomain: string;
  protectionEnabled: boolean;
  protectionMode: ProtectionMode;
  blockedActionTypes: ActionType[];
  storyProtectionEnabled: boolean;
  highlightWarningEnabled: boolean;
  /** 일시 중지 만료 시각(epoch ms). null 이면 중지 안 함 */
  suspendedUntil: number | null;
  updatedAt: number;
}

export const DEFAULT_PREFERENCE: ProtectionPreference = {
  websiteDomain: 'www.instagram.com',
  protectionEnabled: true,
  protectionMode: 'confirm',
  blockedActionTypes: ['like', 'follow', 'dm_reaction'],
  storyProtectionEnabled: true,
  highlightWarningEnabled: true,
  suspendedUntil: null,
  updatedAt: 0,
};

/** 저장소에서 읽은 값을 검증하고 기본값과 합친다 (손상·구버전 값 방어). */
export function sanitizePreference(raw: unknown): ProtectionPreference {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<ProtectionPreference>;
  const d = DEFAULT_PREFERENCE;
  return {
    websiteDomain: typeof r.websiteDomain === 'string' ? r.websiteDomain : d.websiteDomain,
    protectionEnabled: typeof r.protectionEnabled === 'boolean' ? r.protectionEnabled : d.protectionEnabled,
    protectionMode: r.protectionMode === 'strict' || r.protectionMode === 'confirm' ? r.protectionMode : d.protectionMode,
    blockedActionTypes: Array.isArray(r.blockedActionTypes)
      ? r.blockedActionTypes.filter((a): a is ActionType => (ACTION_TYPES as readonly string[]).includes(a))
      : [...d.blockedActionTypes],
    storyProtectionEnabled: typeof r.storyProtectionEnabled === 'boolean' ? r.storyProtectionEnabled : d.storyProtectionEnabled,
    highlightWarningEnabled: typeof r.highlightWarningEnabled === 'boolean' ? r.highlightWarningEnabled : d.highlightWarningEnabled,
    suspendedUntil: typeof r.suspendedUntil === 'number' ? r.suspendedUntil : null,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 0,
  };
}

/**
 * 실제로 보호할 동작. 스토리·하이라이트는 팝업의 별도 토글(storyProtectionEnabled, highlightWarningEnabled)이 결정한다.
 */
export function effectiveActions(p: ProtectionPreference): ActionType[] {
  const base: ActionType[] = p.blockedActionTypes.filter((a) => a !== 'story_open' && a !== 'highlight_open');
  if (p.storyProtectionEnabled) base.push('story_open');
  if (p.highlightWarningEnabled) base.push('highlight_open');
  return base;
}

/** 팝업의 "보호할 동작" 목록에 보여줄 동작 (스토리·하이라이트는 별도 토글) */
export const INTERACTION_ACTIONS = ACTION_TYPES.filter((a) => a !== 'story_open' && a !== 'highlight_open');

export function isSuspended(p: ProtectionPreference, now = Date.now()) {
  return p.suspendedUntil !== null && p.suspendedUntil > now;
}

const KEY = 'recall.guard.preference';

export async function loadPreference(storage: chrome.storage.StorageArea = chrome.storage.local) {
  const got = await storage.get(KEY);
  return sanitizePreference(got[KEY]);
}

export async function savePreference(p: ProtectionPreference, storage: chrome.storage.StorageArea = chrome.storage.local) {
  const clean = sanitizePreference({ ...p, updatedAt: Date.now() });
  await storage.set({ [KEY]: clean });
  return clean;
}

export const PREFERENCE_KEY = KEY;
