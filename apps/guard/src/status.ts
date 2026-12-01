import { rulesFor, type InteractionRule } from './rules';
import { isSuspended, type ActionType, type ProtectionPreference } from './settings';

/**
 * 팝업·페이지에 보여줄 보호 상태 (4.7.1, 8.7, 10.9).
 * "보호 켜짐"(enabled) 과 "이 페이지에서 검증된 보호"(verified) 를 반드시 구분한다.
 * 검증된 규칙이 없는 동작은 보호된다고 표시하지 않는다.
 */
export type StatusKind = 'off' | 'suspended' | 'unsupported' | 'enabled_unverified' | 'verified' | 'partially_verified';

export interface ProtectionStatus {
  kind: StatusKind;
  label: string;
  detail: string;
  protectedActions: ActionType[];
  unprotectedActions: ActionType[];
}

export function computeStatus(
  pref: ProtectionPreference,
  url: URL | null,
  rules?: InteractionRule[],
  now = Date.now(),
): ProtectionStatus {
  const wanted = pref.blockedActionTypes;
  if (!pref.protectionEnabled)
    return { kind: 'off', label: '보호 꺼짐', detail: '모든 상호작용이 평소처럼 동작해요.', protectedActions: [], unprotectedActions: wanted };
  if (isSuspended(pref, now))
    return {
      kind: 'suspended',
      label: '보호 일시 중지',
      detail: `${new Date(pref.suspendedUntil!).toLocaleTimeString('ko-KR')}까지 중지돼요.`,
      protectedActions: [],
      unprotectedActions: wanted,
    };
  if (!url || url.hostname !== 'www.instagram.com')
    return { kind: 'unsupported', label: '지원하지 않는 페이지', detail: '이 페이지는 보호할 수 없어요.', protectedActions: [], unprotectedActions: wanted };

  const active = rulesFor(url, rules);
  const covered = wanted.filter((a) => active.some((r) => r.action === a));
  const missing = wanted.filter((a) => !covered.includes(a));
  if (covered.length === 0)
    return {
      kind: 'enabled_unverified',
      label: '보호 켜짐 · 검증 안 됨',
      detail: '이 페이지에서 동작을 확실히 가로챌 수 있는 검증된 규칙이 아직 없어요. 실수로 누르지 않도록 주의하세요.',
      protectedActions: [],
      unprotectedActions: missing,
    };
  return {
    kind: missing.length ? 'partially_verified' : 'verified',
    label: missing.length ? '일부 동작만 보호 중' : '보호 중(검증됨)',
    detail: missing.length ? '일부 동작은 아직 보호되지 않아요.' : '선택한 동작이 이 페이지에서 보호돼요.',
    protectedActions: covered,
    unprotectedActions: missing,
  };
}
