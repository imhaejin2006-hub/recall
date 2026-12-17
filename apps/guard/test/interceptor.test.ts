// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDialog, DIALOG_HOST_ID } from '../src/dialog';
import { Guard, type GuardDeps } from '../src/interceptor';
import { INSTAGRAM_RULES, scanControls, rulesFor } from '../src/rules';
import { DEFAULT_PREFERENCE, effectiveActions, type ProtectionPreference } from '../src/settings';
// @ts-expect-error — 합성 사이트 스크립트(JS)
import { installSite } from '../../../fixtures/synthetic/instagram-web/site.mjs';

/**
 * 합성 Instagram 비슷한 페이지(fixtures/synthetic/instagram-web)에서 가로채기 동작을 검증한다.
 * 사이트 쪽 리스너는 document 에 위임 등록돼 있어(React 와 같은 방식), Guard 가 먼저 멈추지 않으면 동작이 기록된다.
 */
const FIX = fileURLToPath(new URL('../../../fixtures/synthetic/instagram-web/', import.meta.url));

type Page = 'feed' | 'profile' | 'direct' | 'story';
const PATH: Record<Page, string> = {
  feed: '/',
  profile: '/minji.k/',
  direct: '/direct/t/1234/',
  story: '/stories/minji.k/3456/',
};

let opened: Window[] = [];
afterEach(() => {
  closeDialog();
  opened.forEach((w) => w.close());
  opened = [];
});

function setup(page: Page, patch: Partial<ProtectionPreference> = {}) {
  const win = new Window({ url: `https://www.instagram.com${PATH[page]}` });
  opened.push(win);
  const html = readFileSync(`${FIX}${page}.html`, 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  win.document.write(html);
  const doc = win.document as unknown as Document;
  installSite(doc, win);
  let pref: ProtectionPreference = { ...DEFAULT_PREFERENCE, ...patch };
  const calls = { suspend: 0, settings: 0 };
  const guard = new Guard({
    doc,
    win: win as unknown as GuardDeps['win'],
    getPref: () => pref,
    suspend: (m) => {
      calls.suspend++;
      pref = { ...pref, suspendedUntil: Date.now() + m * 60_000 };
    },
    openSettings: () => void calls.settings++,
  });
  guard.install();
  const actions = () => (win as unknown as { __actions: string[] }).__actions;
  const $ = (sel: string) => {
    const el = doc.querySelector(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  };
  const byAction = (a: string) => $(`[data-site-action="${a}"]`);
  const fire = (el: Element, type: string, init: Record<string, unknown> = {}) => {
    const Ctor = type.startsWith('key') ? win.KeyboardEvent : type === 'submit' ? win.Event : win.MouseEvent;
    el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, composed: true, ...init }) as unknown as Event);
  };
  const click = (el: Element) => {
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) fire(el, t);
  };
  const dialog = () => doc.getElementById(DIALOG_HOST_ID)?.shadowRoot ?? null;
  const dialogTitle = () => dialog()?.querySelector('h2')?.textContent ?? null;
  const buttons = () => [...(dialog()?.querySelectorAll('button') ?? [])].map((b) => (b as HTMLElement).dataset.id);
  const choose = async (id: string) => {
    (dialog()!.querySelector(`[data-id="${id}"]`) as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { win, doc, guard, actions, $, byAction, fire, click, dialogTitle, buttons, choose, calls, setPref: (p: Partial<ProtectionPreference>) => (pref = { ...pref, ...p }) };
}

describe('확인 모드 — 막고 묻고, 허용하면 정확히 한 번만 실행 (4.7, 4.7.1, 8.8)', () => {
  it('좋아요: 막힘 → 확인 창 → 한 번 허용 → 다음 클릭은 다시 막힘', async () => {
    const t = setup('feed');
    t.click(t.byAction('like'));
    expect(t.actions()).toEqual([]);
    expect(t.dialogTitle()).toBe('좋아요 확인');
    expect(t.buttons()).toEqual(['cancel', 'allow', 'settings']);
    expect(t.guard.machine.state).toBe('AWAITING_CONFIRMATION');
    await t.choose('allow');
    expect(t.actions()).toEqual(['like']);
    expect(t.guard.machine.state).toBe('PROTECTED');
    t.click(t.byAction('like'));
    expect(t.actions()).toEqual(['like']);
    expect(t.dialogTitle()).toBe('좋아요 확인');
    await t.choose('cancel');
    expect(t.actions()).toEqual(['like']);
    expect(t.guard.log.map((l) => l.outcome)).toEqual(['allowed_once', 'cancelled']);
  });

  it('pointerdown·mousedown 단계부터 사이트에 전달되지 않는다', () => {
    const t = setup('feed');
    const seen: string[] = [];
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) t.doc.addEventListener(type, () => seen.push(type));
    t.click(t.byAction('like'));
    expect(seen).toEqual([]);
  });

  it('키보드 Enter로 누른 role="button" 하트도 막는다', async () => {
    const t = setup('feed');
    t.fire(t.byAction('like'), 'keydown', { key: 'Enter' });
    expect(t.actions()).toEqual([]);
    expect(t.dialogTitle()).toBe('좋아요 확인');
    await t.choose('allow');
    expect(t.actions()).toEqual(['like']);
  });

  it('댓글의 작은 하트, 팔로우, 팔로우 취소도 각각 막는다', async () => {
    const feed = setup('feed');
    feed.click(feed.byAction('like-comment'));
    expect(feed.dialogTitle()).toBe('좋아요 확인');
    await feed.choose('cancel');
    feed.click(feed.byAction('follow-feed'));
    expect(feed.dialogTitle()).toBe('팔로우 확인');
    await feed.choose('cancel');
    const profile = setup('profile');
    profile.click(profile.byAction('unfollow'));
    expect(profile.dialogTitle()).toBe('팔로우 확인');
    await profile.choose('allow');
    expect(profile.actions()).toEqual(['unfollow']);
  });

  it('사진 더블클릭 좋아요는 막지만 다시 실행할 수 없으므로 "보호 중지"만 제안', async () => {
    const t = setup('feed');
    t.fire(t.$('.media img'), 'dblclick');
    expect(t.actions()).toEqual([]);
    expect(t.buttons()).toEqual(['cancel', 'suspend', 'settings']);
    await t.choose('suspend');
    expect(t.calls.suspend).toBe(1);
    t.fire(t.$('.media img'), 'dblclick');
    expect(t.actions()).toEqual(['like-dblclick']); // 일시 중지 동안은 통과
  });
});

describe('엄격 모드 (4.7)', () => {
  it('허용 버튼 없이 차단만 한다', async () => {
    const t = setup('feed', { protectionMode: 'strict' });
    t.click(t.byAction('follow-feed'));
    expect(t.dialogTitle()).toBe('팔로우 차단됨');
    expect(t.buttons()).toEqual(['cancel', 'settings']);
    expect(t.guard.machine.state).toBe('ACTION_BLOCKED');
    await t.choose('settings');
    expect(t.calls.settings).toBe(1);
    expect(t.actions()).toEqual([]);
    expect(t.guard.machine.state).toBe('PROTECTED');
  });
});

describe('보호 대상이 아닌 것은 건드리지 않는다', () => {
  it('저장·댓글 보기·공유 열기·더 보기·프로필 이동·메시지 버튼은 통과', () => {
    const feed = setup('feed');
    for (const a of ['save', 'open-comments', 'open-share', 'more', 'open-profile']) feed.click(feed.byAction(a));
    expect(feed.actions()).toEqual(['save', 'open-comments', 'open-share', 'more', 'open-profile']);
    feed.fire(feed.$('header a[href="/minji.k/"] img'), 'dblclick'); // 작성자 사진 더블클릭은 좋아요가 아님
    const profile = setup('profile');
    for (const a of ['open-dm', 'open-followers', 'close-dialog']) profile.click(profile.byAction(a));
    expect(profile.actions()).toEqual(['open-dm', 'open-followers', 'close-dialog']);
    expect(feed.dialogTitle()).toBeNull();
  });

  it('보호 끔·일시 중지·해당 동작 해제 시 통과', () => {
    const t = setup('feed', { protectionEnabled: false });
    t.click(t.byAction('like'));
    t.setPref({ protectionEnabled: true, suspendedUntil: Date.now() + 60_000 });
    t.click(t.byAction('like'));
    t.setPref({ suspendedUntil: null, blockedActionTypes: ['follow'] });
    t.click(t.byAction('like'));
    expect(t.actions()).toEqual(['like', 'like', 'like']);
  });

  it('보내기·댓글은 기본값에서는 보호하지 않는다', () => {
    const t = setup('feed');
    t.click(t.byAction('share-send'));
    t.click(t.byAction('comment-post'));
    expect(t.actions()).toEqual(['share-send', 'comment-post']);
  });
});

describe('메시지·댓글 보내기', () => {
  const on = { blockedActionTypes: ['like', 'follow', 'dm_reaction', 'send_message', 'comment'] as ProtectionPreference['blockedActionTypes'] };

  it('댓글 입력창 Enter → 확인 → 게시 버튼으로 한 번 실행', async () => {
    const t = setup('feed', on);
    t.fire(t.$('textarea'), 'keydown', { key: 'Enter' });
    expect(t.dialogTitle()).toBe('댓글 게시 확인');
    await t.choose('allow');
    expect(t.actions()).toEqual(['comment-post']);
    t.fire(t.$('textarea'), 'keydown', { key: 'Enter', shiftKey: true }); // 줄바꿈은 통과
    expect(t.dialogTitle()).toBeNull();
  });

  it('댓글 폼 submit 과 공유 창의 보내기 버튼', async () => {
    const t = setup('feed', on);
    t.fire(t.$('form'), 'submit');
    expect(t.dialogTitle()).toBe('댓글 게시 확인');
    await t.choose('cancel');
    t.click(t.byAction('share-send'));
    expect(t.dialogTitle()).toBe('메시지 보내기 확인');
    await t.choose('cancel');
    expect(t.actions()).toEqual([]);
  });

  it('DM 입력창 Enter → 허용하면 보내기 버튼 클릭', async () => {
    const t = setup('direct', on);
    t.fire(t.$('[role="textbox"]'), 'keydown', { key: 'Enter' });
    expect(t.actions()).toEqual([]);
    await t.choose('allow');
    expect(t.actions()).toEqual(['dm-send']);
  });

  it('한글 조합 중 Enter는 막지 않는다', () => {
    const t = setup('direct', on);
    t.fire(t.$('[role="textbox"]'), 'keydown', { key: 'Enter', isComposing: true });
    expect(t.actions()).toEqual(['dm-enter']);
  });

  it('스토리 답장 Enter: 보낼 버튼을 못 찾으면 보호 중지를 안내', async () => {
    const t = setup('story', on);
    t.fire(t.$('textarea'), 'keydown', { key: 'Enter' });
    await t.choose('allow');
    expect(t.dialogTitle()).toBe('다시 실행하지 못했어요');
    await t.choose('cancel');
    expect(t.actions()).toEqual([]);
    expect(t.guard.log.at(-1)?.outcome).toBe('replay_failed');
  });
});

describe('DM 반응 (4.7)', () => {
  it('DM 하트·반응 버튼·메시지 더블클릭', async () => {
    const t = setup('direct');
    t.click(t.byAction('dm-heart'));
    expect(t.dialogTitle()).toBe('DM 반응 확인');
    await t.choose('cancel');
    t.click(t.byAction('dm-react-open'));
    expect(t.dialogTitle()).toBe('DM 반응 확인');
    await t.choose('cancel');
    t.fire(t.$('.bubble'), 'dblclick');
    expect(t.buttons()).toEqual(['cancel', 'suspend', 'settings']);
    await t.choose('cancel');
    t.click(t.byAction('dm-reply'));
    t.fire(t.byAction('dm-link'), 'dblclick');
    expect(t.actions()).toEqual(['dm-reply']);
  });
});

describe('스토리·하이라이트 (4.8, 4.9, 8.9)', () => {
  it('스토리 트레이·스토리 링크·테두리 있는 프로필 사진', async () => {
    const t = setup('feed');
    for (const a of ['open-story-tray', 'open-story-link', 'open-story-avatar']) {
      t.click(t.byAction(a));
      expect(t.dialogTitle()).toBe('스토리 열기 확인');
      await t.choose('cancel');
    }
    // 이름은 바깥 버튼에만 있고, 실제로 누르는 건 안쪽의 이름 없는 버튼·사진
    for (const el of [t.$('[data-site-action="open-story-nested"] button'), t.$('[data-site-action="open-story-nested"] img')]) {
      t.click(el);
      expect(t.dialogTitle()).toBe('스토리 열기 확인');
      await t.choose('cancel');
    }
    expect(t.actions()).toEqual([]);
    t.click(t.byAction('open-story-link'));
    expect(t.buttons()).toContain('allow');
    await t.choose('allow');
    expect(t.actions()).toEqual(['open-story-link']);
  });

  it('스토리 보는 중 "다음" 버튼과 → 키', async () => {
    const t = setup('story');
    t.click(t.byAction('story-next'));
    expect(t.dialogTitle()).toBe('스토리 열기 확인');
    await t.choose('cancel');
    t.fire(t.doc.body, 'keydown', { key: 'ArrowRight' });
    expect(t.buttons()).toEqual(['cancel', 'suspend', 'settings']);
    await t.choose('cancel');
    t.click(t.byAction('story-pause'));
    expect(t.actions()).toEqual(['story-pause']);
  });

  it('하이라이트는 게시 시각을 알 수 없다고 안내하고, 스토리 경고와 따로 켜고 끈다', async () => {
    const t = setup('profile', { storyProtectionEnabled: false });
    t.click(t.byAction('open-story-profile'));
    expect(t.actions()).toEqual(['open-story-profile']);
    t.click(t.byAction('open-highlight-cover'));
    expect(t.dialogTitle()).toBe('하이라이트 열람 안내');
    await t.choose('allow');
    t.click(t.byAction('open-highlight-link'));
    expect(t.dialogTitle()).toBe('하이라이트 열람 안내');
    await t.choose('cancel');
    expect(t.actions()).toEqual(['open-story-profile', 'open-highlight-cover']);
    t.setPref({ highlightWarningEnabled: false });
    t.click(t.byAction('open-highlight-link'));
    expect(t.actions().at(-1)).toBe('open-highlight-link');
  });
});

describe('진단 — 화면의 보호 대상 컨트롤 수 (MutationObserver 스캔)', () => {
  it('합성 피드에서 동작별 개수', () => {
    const t = setup('feed', { blockedActionTypes: ['like', 'follow', 'send_message', 'comment'] });
    const rules = rulesFor(new URL('https://www.instagram.com/'), INSTAGRAM_RULES).filter((r) =>
      effectiveActions({ ...DEFAULT_PREFERENCE, blockedActionTypes: ['like', 'follow', 'send_message', 'comment'] }).includes(r.action),
    );
    expect(scanControls(t.doc, rules)).toEqual({ like: 2, follow: 1, comment: 2, send_message: 1, story_open: 4 });
  });
});

describe('휴대폰 웹 터치 (Firefox Android · Safari iOS)', () => {
  /** 브라우저처럼: touchstart → (이동) → touchend → touchend 가 취소되지 않았을 때만 click 을 만든다 */
  function touchKit(t: ReturnType<typeof setup>) {
    const w = t.win as unknown as { TouchEvent: typeof TouchEvent };
    const send = (el: Element, type: string, x: number, y: number) => {
      const touch = { identifier: 1, target: el, clientX: x, clientY: y };
      const ev = new w.TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        touches: type === 'touchend' ? [] : [touch],
        changedTouches: [touch],
      } as unknown as TouchEventInit);
      el.dispatchEvent(ev);
      return ev;
    };
    const tap = (el: Element, x = 50, y = 50, endX = x, endY = y) => {
      send(el, 'touchstart', x, y);
      const end = send(el, 'touchend', endX, endY);
      if (!end.defaultPrevented && Math.hypot(endX - x, endY - y) <= 10) t.fire(el, 'click');
    };
    return { send, tap };
  }

  it('하트 탭 → 안내 창, 사이트에는 전달 안 됨 → 허용하면 한 번 실행', async () => {
    const t = setup('feed');
    const { tap } = touchKit(t);
    tap(t.byAction('like'));
    expect(t.dialogTitle()).toBe('좋아요 확인');
    expect(t.actions()).toEqual([]);
    await t.choose('allow');
    expect(t.actions()).toEqual(['like']);
  });

  it('하트 위에서 시작한 스크롤은 막지 않고 안내 창도 띄우지 않는다', () => {
    const t = setup('feed');
    const { send, tap } = touchKit(t);
    const start = send(t.byAction('like'), 'touchstart', 50, 50);
    expect(start.defaultPrevented).toBe(false); // 스크롤 허용
    send(t.byAction('like'), 'touchend', 50, 140);
    tap(t.byAction('like'), 50, 50, 50, 140);
    expect(t.dialogTitle()).toBeNull();
    expect(t.actions()).toEqual([]);
  });

  it('사진 두 번 탭 좋아요 → 두 번째 탭에서 막고 "보호 중지"만 제안', async () => {
    const t = setup('feed');
    const { tap } = touchKit(t);
    const img = t.$('.media img');
    tap(img, 100, 100);
    tap(img, 104, 102);
    expect(t.actions()).not.toContain('like-dblclick:tap');
    expect(t.dialogTitle()).toBe('좋아요 확인');
    expect(t.buttons()).toEqual(['cancel', 'suspend', 'settings']);
    await t.choose('cancel');
    expect(t.guard.log.at(-1)?.ruleId).toBe('ig-like-double-click');
  });

  it('보호를 끄면 두 번 탭 좋아요가 사이트에 그대로 전달된다 (합성 사이트 동작 확인)', () => {
    const t = setup('feed', { protectionEnabled: false });
    const { tap } = touchKit(t);
    const img = t.$('.media img');
    tap(img, 100, 100);
    tap(img, 104, 102);
    expect(t.actions()).toContain('like-dblclick:tap');
  });

  it('간격이 먼 두 탭, 멀리 떨어진 두 탭은 두 번 탭으로 보지 않는다', () => {
    const t = setup('feed');
    const { tap } = touchKit(t);
    const img = t.$('.media img');
    tap(img, 100, 100);
    tap(img, 220, 100); // 120px 떨어짐
    expect(t.dialogTitle()).toBeNull();
  });

  it('DM 메시지 두 번 탭 반응', () => {
    const t = setup('direct');
    const { tap } = touchKit(t);
    tap(t.$('.bubble'), 30, 30);
    tap(t.$('.bubble'), 31, 31);
    expect(t.dialogTitle()).toBe('DM 반응 확인');
  });

  it('보호 대상이 아닌 버튼은 탭이 그대로 동작', () => {
    const t = setup('feed');
    const { tap } = touchKit(t);
    tap(t.byAction('save'));
    expect(t.actions()).toEqual(['save']);
    expect(t.dialogTitle()).toBeNull();
  });
});
