import { rulesFor, type InteractionRule } from './rules';
import { effectiveActions, isSuspended, type ActionType, type ProtectionPreference } from './settings';

/**
 * 팝업·페이지에 보여줄 보호 상태 (4.7.1, 8.7, 10.9).
 * kind 는 "보호 켜짐"·"규칙 동작 중"·"실제 사이트에서 검증됨"을 구분한다(개발·테스트용).
 * 사용자에게 보이는 label·detail 에는 검증 단계를 드러내지 않는다. 규칙이 없는 동작은 보호된다고 표시하지 않는다.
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
      label: '보호 켜짐',
      detail: '이 화면에는 막을 버튼이 없어요. 피드·프로필·DM 화면에서 동작해요.',
      ...base,
    };
  if (verified.length === 0)
    return {
      kind: 'active_unverified',
      label: '보호 중',
      detail: '누르기 전에 먼저 멈추고 물어봐요.',
      ...base,
    };
  const all = verified.length === wanted.length;
  return {
    kind: all ? 'verified' : 'partially_verified',
    label: '보호 중',
    detail: '누르기 전에 먼저 멈추고 물어봐요.',
    ...base,
  };
}
