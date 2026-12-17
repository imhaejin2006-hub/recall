import { closestControl, closestTextInput, controlLabel, inputLabel, linkPath } from './dom';
import type { ActionType } from './settings';

/**
 * 사이트별·버전별 상호작용 규칙 (9.6, 10.9).
 *
 * 규칙은 Instagram의 난독화된 CSS 클래스가 아니라 접근성 이름(aria-label·버튼 글자)과 링크 경로처럼
 * 비교적 오래 유지되는 신호로 컨트롤을 찾는다. 한국어·영어 화면을 모두 지원한다.
 *
 * 모든 규칙은 합성 페이지(fixtures/synthetic/instagram-web)에서 자동 테스트하지만, 실제 Instagram에서
 * 확인한 날짜(verifiedOn)가 없으면 "검증됨"으로 표시하지 않는다.
 */

/** 가로챈 사용자 입력 */
export type GuardEvent =
  | { kind: 'activate'; target: Element } // 클릭·탭·컨트롤 위에서 Enter/Space
  | { kind: 'dblclick'; target: Element }
  | { kind: 'key'; target: Element; key: string; shiftKey: boolean; isComposing: boolean }
  | { kind: 'submit'; target: Element }; // form submit

export interface InteractionRule {
  id: string;
  action: ActionType;
  /** 지원하는 URL 경로 패턴 */
  paths: RegExp[];
  /** 이 입력이 이 동작을 일으키면 보호할 컨트롤(또는 입력창)을 돌려준다 */
  detect(ev: GuardEvent): Element | null;
  /**
   * 확인 모드에서 "이번 한 번 허용"을 눌렀을 때 원래 동작을 한 번 실행한다.
   * 안전하게 다시 실행할 방법이 없으면 생략 — 그때는 보호를 잠시 멈춰야 진행할 수 있다(4.7.1).
   */
  replay?(control: Element): boolean;
  /** label: 접근성 이름·경로로 식별 / heuristic: 구조로 추정 */
  confidence: 'label' | 'heuristic';
  /** 실제 Instagram Web에서 마지막으로 검증한 날짜(YYYY-MM-DD). null = 아직 검증 안 함 */
  verifiedOn: string | null;
  description: string;
}

export const RULESET_VERSION = '2026.12.02-1';

const ANY = /^\//;
const NOT_DM = /^\/(?!direct\/)/;
const DM = /^\/direct\//;

const LIKE_LABELS = new Set(['좋아요', '좋아요 취소', 'Like', 'Unlike']);
const FOLLOW_LABELS = new Set(['팔로우', '맞팔로우 하기', '맞팔로우하기', '팔로우하기', 'Follow', 'Follow Back', 'Follow back']);
const UNFOLLOW_LABELS = new Set(['팔로우 취소', 'Unfollow']);
const SEND_LABELS = new Set(['보내기', '전송', 'Send']);
const POST_LABELS = new Set(['게시', 'Post']);
const DM_REACT = /^(React|React to message|반응|반응 남기기|공감)$|반응 남기기/;
const NEXT_STORY = new Set(['다음', 'Next']);

const STORY_PATH = /^\/stories\/(?!highlights\/)[^/]+/;
const HIGHLIGHT_PATH = /^\/stories\/highlights\//;
const HIGHLIGHT_TEXT = /하이라이트|highlight/i;
const STORY_TEXT = /스토리|story/i;

const click = (el: Element) => {
  (el as HTMLElement).click();
  return true;
};

const activated = (ev: GuardEvent) => (ev.kind === 'activate' ? closestControl(ev.target) : null);
const isEnterSubmit = (ev: GuardEvent): ev is Extract<GuardEvent, { kind: 'key' }> =>
  ev.kind === 'key' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing;

/** 컨트롤이 하이라이트를 여는지 */
export function isHighlightControl(c: Element): boolean {
  const path = linkPath(c);
  if (path && HIGHLIGHT_PATH.test(path)) return true;
  if (HIGHLIGHT_TEXT.test(c.getAttribute('aria-label') ?? '')) return true;
  return [...c.querySelectorAll('img[alt]')].some((img) => HIGHLIGHT_TEXT.test(img.getAttribute('alt') ?? ''));
}

/** 같은 폼(또는 가까운 영역) 안에서 라벨이 맞는 버튼 찾기 */
function findNear(from: Element, labels: Set<string>): Element | null {
  let scope: Element | null = from.closest('form') ?? from.parentElement;
  for (let depth = 0; scope && depth < 6; depth++, scope = scope.parentElement) {
    const hit = [...scope.querySelectorAll('button, [role="button"]')].find((b) => labels.has(controlLabel(b)));
    if (hit) return hit;
  }
  return null;
}

const isCommentBox = (el: Element) => /댓글|comment/i.test(inputLabel(el));
const isMessageBox = (el: Element) => /메시지|message|답장|reply/i.test(inputLabel(el));

export const INSTAGRAM_RULES: InteractionRule[] = [
  {
    id: 'ig-like-button',
    action: 'like',
    paths: [NOT_DM],
    confidence: 'label',
    verifiedOn: null,
    description: '하트(좋아요/좋아요 취소) 버튼 — 게시물·릴스·댓글',
    detect: (ev) => {
      const c = activated(ev);
      return c && LIKE_LABELS.has(controlLabel(c)) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-like-double-click',
    action: 'like',
    paths: [NOT_DM],
    confidence: 'heuristic',
    verifiedOn: null,
    description: '게시물 사진·영상 더블클릭 좋아요',
    detect: (ev) => {
      if (ev.kind !== 'dblclick') return null;
      const article = ev.target.closest('article');
      if (!article || closestTextInput(ev.target) || ev.target.closest('header')) return null; // 작성자 프로필 사진 제외
      const c = closestControl(ev.target);
      if (c && c !== article && !c.querySelector('img, video')) return null; // 일반 버튼 더블클릭은 제외
      return ev.target.closest('img, video') ?? (ev.target.querySelector('img, video') ? ev.target : article);
    },
    // 더블클릭을 똑같이 다시 만들 수 없다 → 진행하려면 하트 버튼을 쓰거나 보호를 잠시 멈춘다
  },
  {
    id: 'ig-follow-button',
    action: 'follow',
    paths: [NOT_DM],
    confidence: 'label',
    verifiedOn: null,
    description: '팔로우·맞팔로우 버튼, 팔로우 취소 확인 버튼',
    detect: (ev) => {
      const c = activated(ev);
      if (!c) return null;
      const l = controlLabel(c);
      return FOLLOW_LABELS.has(l) || UNFOLLOW_LABELS.has(l) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-dm-reaction',
    action: 'dm_reaction',
    paths: [DM],
    confidence: 'label',
    verifiedOn: null,
    description: 'DM 메시지 반응 버튼과 하트',
    detect: (ev) => {
      const c = activated(ev);
      if (!c) return null;
      const l = controlLabel(c);
      return DM_REACT.test(l) || LIKE_LABELS.has(l) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-dm-double-click',
    action: 'dm_reaction',
    paths: [/^\/direct\/t\//],
    confidence: 'heuristic',
    verifiedOn: null,
    description: 'DM 메시지 더블클릭 하트 반응',
    detect: (ev) => (ev.kind === 'dblclick' && !closestTextInput(ev.target) && !closestControl(ev.target)?.matches('a[href]') ? ev.target : null),
  },
  {
    id: 'ig-send-button',
    action: 'send_message',
    paths: [ANY],
    confidence: 'label',
    verifiedOn: null,
    description: 'DM 보내기 버튼, 게시물 공유 창의 보내기 버튼',
    detect: (ev) => {
      const c = activated(ev);
      return c && SEND_LABELS.has(controlLabel(c)) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-send-enter',
    action: 'send_message',
    paths: [ANY],
    confidence: 'label',
    verifiedOn: null,
    description: 'DM 입력창·스토리 답장 입력창에서 Enter로 보내기',
    detect: (ev) => {
      if (!isEnterSubmit(ev)) return null;
      const box = closestTextInput(ev.target);
      return box && isMessageBox(box) ? box : null;
    },
    replay: (box) => {
      const btn = findNear(box, SEND_LABELS);
      return btn ? click(btn) : false;
    },
  },
  {
    id: 'ig-comment-post',
    action: 'comment',
    paths: [NOT_DM],
    confidence: 'label',
    verifiedOn: null,
    description: '댓글 게시 버튼, 댓글 입력창 Enter, 댓글 폼 제출',
    detect: (ev) => {
      if (ev.kind === 'activate') {
        const c = closestControl(ev.target);
        if (!c || !POST_LABELS.has(controlLabel(c))) return null;
        const form = c.closest('form');
        const box = form?.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
        return box && isCommentBox(box) ? c : null;
      }
      if (isEnterSubmit(ev)) {
        const box = closestTextInput(ev.target);
        return box && box.tagName === 'TEXTAREA' && isCommentBox(box) ? box : null;
      }
      if (ev.kind === 'submit') {
        const box = ev.target.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
        return box && isCommentBox(box) ? ev.target : null;
      }
      return null;
    },
    replay: (el) => {
      if (POST_LABELS.has(controlLabel(el)) && el.tagName !== 'FORM') return click(el);
      const btn = findNear(el, POST_LABELS);
      if (btn) return click(btn);
      const form = el.closest('form') as HTMLFormElement | null;
      if (!form) return false;
      form.requestSubmit();
      return true;
    },
  },
  {
    id: 'ig-highlight-open',
    action: 'highlight_open',
    paths: [ANY],
    confidence: 'label',
    verifiedOn: null,
    description: '프로필 하이라이트 열기 (/stories/highlights/ 링크, 하이라이트 표지)',
    detect: (ev) => {
      const c = activated(ev);
      return c && isHighlightControl(c) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-story-link',
    action: 'story_open',
    paths: [ANY],
    confidence: 'label',
    verifiedOn: null,
    description: '스토리 링크(/stories/아이디/)와 스토리 트레이 버튼',
    detect: (ev) => {
      const c = activated(ev);
      if (!c || isHighlightControl(c)) return null;
      const path = linkPath(c);
      if (path && STORY_PATH.test(path)) return c;
      return STORY_TEXT.test(c.getAttribute('aria-label') ?? '') ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-story-ring',
    action: 'story_open',
    paths: [NOT_DM],
    confidence: 'heuristic',
    verifiedOn: null,
    description: '스토리 테두리(링)가 있는 프로필 사진',
    detect: (ev) => {
      const c = activated(ev);
      if (!c || isHighlightControl(c)) return null;
      return c.querySelector('canvas') && c.querySelector('img') ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-story-next',
    action: 'story_open',
    paths: [STORY_PATH],
    confidence: 'label',
    verifiedOn: null,
    description: '스토리 보는 중 "다음" 버튼으로 다음 스토리 열기',
    detect: (ev) => {
      const c = activated(ev);
      return c && NEXT_STORY.has(controlLabel(c)) ? c : null;
    },
    replay: click,
  },
  {
    id: 'ig-story-next-key',
    action: 'story_open',
    paths: [STORY_PATH],
    confidence: 'label',
    verifiedOn: null,
    description: '스토리 보는 중 → 키로 다음 스토리 열기',
    detect: (ev) => (ev.kind === 'key' && ev.key === 'ArrowRight' && !closestTextInput(ev.target) ? ev.target : null),
    // 키 입력은 다시 만들 수 없다 → "다음" 버튼을 쓰거나 보호를 잠시 멈춘다
  },
];

export function rulesFor(url: URL, rules: InteractionRule[] = INSTAGRAM_RULES): InteractionRule[] {
  if (url.hostname !== 'www.instagram.com') return [];
  return rules.filter((r) => r.paths.some((p) => p.test(url.pathname)));
}

export interface Detection {
  rule: InteractionRule;
  control: Element;
}

function detectOnce(ev: GuardEvent, rules: InteractionRule[]): Detection | null {
  for (const rule of rules) {
    const control = rule.detect(ev);
    if (control) return { rule, control };
  }
  return null;
}

/** 바깥쪽 컨트롤까지 몇 겹 올라가 볼지 */
const MAX_NESTED_CONTROLS = 4;

/**
 * 입력 하나를 규칙 목록 순서대로 검사해 첫 일치를 돌려준다.
 * 누르기(activate)는 가장 안쪽 컨트롤만이 아니라 감싸는 바깥 컨트롤도 본다 —
 * 실제 Instagram 스토리 트레이처럼 이름(접근성 라벨)이 바깥 버튼에만 있고, 안쪽에 이름 없는 버튼이 겹쳐 있는 경우.
 */
export function detect(ev: GuardEvent, rules: InteractionRule[]): Detection | null {
  const hit = detectOnce(ev, rules);
  if (hit || ev.kind !== 'activate') return hit;
  let c = closestControl(ev.target);
  for (let i = 0; c && i < MAX_NESTED_CONTROLS; i++) {
    c = closestControl(c.parentElement);
    if (!c) break;
    const outer = detectOnce({ kind: 'activate', target: c }, rules);
    if (outer) return outer;
  }
  return null;
}

/** 화면에 보이는 보호 대상 컨트롤 수 (팝업 진단용, MutationObserver로 갱신) */
export function scanControls(root: ParentNode, rules: InteractionRule[]): Partial<Record<ActionType, number>> {
  const seen = new Set<Element>();
  const counts: Partial<Record<ActionType, number>> = {};
  const bump = (d: Detection | null) => {
    if (!d || seen.has(d.control)) return;
    seen.add(d.control);
    counts[d.rule.action] = (counts[d.rule.action] ?? 0) + 1;
  };
  for (const el of root.querySelectorAll('button, a[href], [role="button"], [role="link"], [role="menuitem"]'))
    bump(detect({ kind: 'activate', target: el }, rules));
  for (const el of root.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
    bump(detect({ kind: 'key', target: el, key: 'Enter', shiftKey: false, isComposing: false }, rules));
  return counts;
}
