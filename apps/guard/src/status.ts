import { rulesFor, type InteractionRule } from './rules';
import { effectiveActions, isSuspended, type ActionType, type ProtectionPreference } from './settings';

/**
 * 팝업·페이지에 보여줄 보호 상태 (4.7.1, 8.7, 10.9).
 * "보호 켜짐"·"규칙 동작 중"·"실제 사이트에서 검증됨"을 반드시 구분한다.
 * 규칙이 없는 동작은 보호된다고 표시하지 않고, 실제 Instagram에서 확인하지 않은 규칙은 "검증됨"이라 하지 않는다.
 */
export type StatusKind =
  | 'off'
  | 'suspended'
  | 'unsupported'
  | 'enabled_unverified' // 켜져 있지만 이 페이지에 맞는 규칙 없음
  | 'active_unverified' // 규칙이 가로채고 있지만 실제 사이트 검증 전
  | 'partially_verified'
  | 'verified';

export interface ProtectionStatus {
  kind: StatusKind;
  label: string;
  detail: string;
  /** 이 페이지에서 규칙이 가로채는 동작 */
  protectedActions: ActionType[];
  /** 그중 실제 Instagram에서 검증된 동작 */
  verifiedActions: ActionType[];
  /** 보호를 원했지만 이 페이지에 규칙이 없는 동작 */
  unprotectedActions: ActionType[];
}

export function computeStatus(
  pref: ProtectionPreference,
  url: URL | null,
  rules?: InteractionRule[],
  now = Date.now(),
): ProtectionStatus {
  const wanted = effectiveActions(pref);
  const none = { protectedActions: [], verifiedActions: [], unprotectedActions: wanted };
  if (!pref.protectionEnabled) return { kind: 'off', label: '보호 꺼짐', detail: '모든 상호작용이 평소처럼 동작해요.', ...none };
  if (isSuspended(pref, now))
    return {
      kind: 'suspended',
      label: '보호 일시 중지',
      detail: `${new Date(pref.suspendedUntil!).toLocaleTimeString('ko-KR')}까지 중지돼요.`,
      ...none,
    };
  if (!url || url.hostname !== 'www.instagram.com')
    return { kind: 'unsupported', label: '지원하지 않는 페이지', detail: 'Instagram Web(www.instagram.com)에서만 동작해요.', ...none };

  const active = rulesFor(url, rules);
  const covered = wanted.filter((a) => active.some((r) => r.action === a));
  const verified = covered.filter((a) => active.filter((r) => r.action === a).every((r) => r.verifiedOn));
  const missing = wanted.filter((a) => !covered.includes(a));
  const base = { protectedActions: covered, verifiedActions: verified, unprotectedActions: missing };

  if (covered.length === 0)
    return {
      kind: 'enabled_unverified',
      label: '보호 켜짐 · 이 페이지 규칙 없음',
      detail: '이 페이지에서 동작을 가로챌 규칙이 없어요. 실수로 누르지 않도록 주의하세요.',
      ...base,
    };
  if (verified.length === 0)
    return {
      kind: 'active_unverified',
      label: '보호 동작 중 · 실제 사이트 검증 전',
      detail: '합성 테스트 페이지에서만 확인한 규칙이에요. Instagram 화면 구조가 다르거나 바뀌면 놓칠 수 있어요.',
      ...base,
    };
  const all = verified.length === wanted.length;
  return {
    kind: all ? 'verified' : 'partially_verified',
    label: all ? '보호 중(검증됨)' : '일부 동작만 검증됨',
    detail: all ? '선택한 동작이 이 페이지에서 검증된 규칙으로 보호돼요.' : '검증되지 않은 동작은 놓칠 수 있어요.',
    ...base,
  };
}
