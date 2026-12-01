import type { ActionType } from './settings';

/**
 * 사이트별·버전별 상호작용 규칙 (9.6, 10.9).
 * Phase 3에서 실제 Instagram Web 컨트롤을 식별하는 규칙을 추가하고, 자동 회귀 테스트로
 * "검증됨(verified)" 상태를 얻은 규칙만 여기에 넣는다. 현재는 검증된 규칙이 없다.
 */
export interface InteractionRule {
  id: string;
  action: ActionType;
  /** 지원하는 URL 경로 패턴 */
  paths: RegExp[];
  /** 컨트롤 식별 함수 — 이벤트 대상에서 위로 올라가며 검사 */
  matches(el: Element): boolean;
  /** 마지막으로 실제 사이트에서 검증한 날짜(YYYY-MM-DD) */
  verifiedOn: string;
}

export const RULESET_VERSION = '0.0.0-skeleton';

export const INSTAGRAM_RULES: InteractionRule[] = [];

export function rulesFor(url: URL, rules: InteractionRule[] = INSTAGRAM_RULES): InteractionRule[] {
  if (url.hostname !== 'www.instagram.com') return [];
  return rules.filter((r) => r.paths.some((p) => p.test(url.pathname)));
}
