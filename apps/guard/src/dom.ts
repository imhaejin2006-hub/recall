/** Instagram Web 컨트롤 식별용 DOM 도우미 (사이트 코드와 무관한 순수 함수) */

export const CONTROL_SELECTOR = 'button, a[href], [role="button"], [role="link"], [role="menuitem"]';

/** 이벤트 대상에서 가장 가까운 클릭 가능한 컨트롤 */
export function closestControl(el: Element | null): Element | null {
  return el?.closest(CONTROL_SELECTOR) ?? null;
}

export const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** 컨트롤의 접근성 이름: aria-label → 내부 svg aria-label/title → 텍스트 */
export function controlLabel(el: Element): string {
  const own = el.getAttribute('aria-label');
  if (own) return norm(own);
  const svg = el.querySelector('svg[aria-label]');
  if (svg) return norm(svg.getAttribute('aria-label'));
  const title = el.querySelector('svg title');
  if (title?.textContent) return norm(title.textContent);
  return norm(el.textContent);
}

/** 링크의 경로(같은 사이트 링크만) */
export function linkPath(el: Element): string | null {
  const a = el.closest('a[href]');
  if (!a) return null;
  try {
    const u = new URL(a.getAttribute('href')!, el.ownerDocument.location?.href || 'https://www.instagram.com/');
    return u.hostname === 'www.instagram.com' || u.hostname === el.ownerDocument.location?.hostname ? u.pathname : null;
  } catch {
    return null;
  }
}

export function isTextInput(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') return ['text', 'search', ''].includes((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('role') === 'textbox';
}

/** 입력창 자신 또는 가장 가까운 편집 가능한 조상 */
export function closestTextInput(el: Element | null): HTMLElement | null {
  let cur: Element | null = el;
  while (cur) {
    if (isTextInput(cur)) return cur as HTMLElement;
    cur = cur.parentElement;
  }
  return null;
}

export const inputLabel = (el: Element) => norm(el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.getAttribute('aria-placeholder'));
