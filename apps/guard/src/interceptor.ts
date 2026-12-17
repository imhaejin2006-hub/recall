/**
 * 상호작용 가로채기 (4.7.1).
 *
 * window 에 캡처 단계 리스너를 document_start 시점에 등록해, Instagram(React)이 이벤트를 받기 전에
 * 보호 대상 컨트롤의 pointer·mouse·touch·click·dblclick·keyboard·submit 입력을 멈춘다.
 * 전송 후 되돌리는 방식은 쓰지 않는다. 확인 모드에서 허용하면 원래 동작을 정확히 한 번만 다시 실행한다.
 */
import { showDialog, isDialogOpen, DIALOG_HOST_ID, type DialogButton } from './dialog';
import { closestControl } from './dom';
import { detect, rulesFor, scanControls, INSTAGRAM_RULES, type Detection, type GuardEvent, type InteractionRule } from './rules';
import { effectiveActions, isSuspended, type ActionType, type ProtectionPreference } from './settings';
import { ProtectionStateMachine, type ProtectionState } from './state';

export interface GuardDeps {
  doc: Document;
  win: Window;
  /** 최신 설정(동기) — content.ts가 chrome.storage 변경을 반영해 캐시한다 */
  getPref(): ProtectionPreference;
  rules?: InteractionRule[];
  suspend(minutes: number): Promise<void> | void;
  openSettings(): void;
  now?(): number;
}

export type Outcome = 'blocked' | 'cancelled' | 'allowed_once' | 'suspended' | 'settings' | 'replay_failed';

export interface GuardLogEntry {
  at: number;
  ruleId: string;
  action: ActionType;
  outcome: Outcome;
}

/** 입력 시작 단계: 조용히 막기만 한다 */
const SILENT = ['pointerdown', 'mousedown', 'pointerup', 'mouseup'] as const;
/** 동작이 실제로 일어나는 단계: 막고 안내 창을 띄운다 */
const LOUD = ['click', 'auxclick', 'dblclick', 'touchend', 'keydown', 'submit'] as const;
/** 휴대폰 터치 — 스크롤을 막지 않도록 따로 처리한다 */
const TOUCH = ['touchstart'] as const;
/** 두 번 탭으로 보는 간격·거리 (휴대폰 브라우저의 더블탭 기준과 비슷하게) */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 40;
/** 손가락이 이만큼 움직이면 탭이 아니라 스크롤로 본다 */
const TAP_SLOP_PX = 10;

const COPY: Record<ActionType, { name: string; body: string; note?: string }> = {
  like: { name: '좋아요', body: '이 게시물에 좋아요(또는 좋아요 취소)를 하려고 해요. 상대가 알림을 받을 수 있어요.' },
  follow: { name: '팔로우', body: '이 계정을 팔로우(또는 팔로우 취소)하려고 해요. 상대가 알림을 받을 수 있어요.' },
  dm_reaction: { name: 'DM 반응', body: 'DM 메시지에 반응을 남기려고 해요. 상대에게 바로 보여요.' },
  send_message: { name: '메시지 보내기', body: '메시지를 보내려고 해요. 보낸 뒤에 취소해도 상대가 이미 봤을 수 있어요.' },
  comment: { name: '댓글 게시', body: '댓글을 게시하려고 해요. 다른 사람에게 공개되고 상대가 알림을 받을 수 있어요.' },
  story_open: {
    name: '스토리 열기',
    body: '스토리를 열면 상대의 열람자 목록에 내 계정이 남을 수 있어요.',
    note: 'Recall Guard는 이미 열린 콘텐츠의 열람 기록이나 읽음 표시를 지우거나 숨기지 못해요.',
  },
  highlight_open: {
    name: '하이라이트 열기',
    body: '이 하이라이트에 있는 스토리의 게시 시각을 확인할 수 없어요. 열면 열람 기록이 남을 수 있어요.',
    note: '게시 시각을 확인할 수 있는 공식 정보가 없어서 "안전함"으로 판단하지 않아요(상태: 알 수 없음).',
  },
};

export class Guard {
  readonly machine = new ProtectionStateMachine('PROTECTED');
  readonly log: GuardLogEntry[] = [];
  /** 허용한 동작을 다시 실행하는 동안(동기 구간)에는 아무것도 막지 않는다 */
  private replaying = false;
  private counts: Partial<Record<ActionType, number>> = {};
  private observer: MutationObserver | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  /** 터치: 시작 위치(스크롤 판별), 직전 탭(두 번 탭 판별), 두 번 탭을 막은 뒤 남은 입력을 삼키는 시각 */
  private touchStart: { x: number; y: number } | null = null;
  private lastTap: { at: number; x: number; y: number } | null = null;
  private swallowUntil = 0;
  private readonly listener = (e: Event) => this.handle(e);

  constructor(private readonly deps: GuardDeps) {}

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  install() {
    for (const t of [...SILENT, ...TOUCH, ...LOUD]) this.deps.win.addEventListener(t, this.listener, { capture: true, passive: false });
  }

  uninstall() {
    for (const t of [...SILENT, ...TOUCH, ...LOUD]) this.deps.win.removeEventListener(t, this.listener, { capture: true });
    this.observer?.disconnect();
  }

  /** 현재 URL·설정에서 실제로 가로챌 규칙 */
  activeRules(): InteractionRule[] {
    const pref = this.deps.getPref();
    if (!pref.protectionEnabled || isSuspended(pref, this.now())) return [];
    const wanted = effectiveActions(pref);
    return rulesFor(new URL(this.deps.doc.location.href), this.deps.rules ?? INSTAGRAM_RULES).filter((r) => wanted.includes(r.action));
  }

  /** MutationObserver 로 화면의 보호 대상 컨트롤 수를 갱신 (팝업 진단용 — 가로채기 자체는 이벤트 위임이라 관찰과 무관) */
  observe() {
    const run = () => {
      this.scanTimer = null;
      this.counts = scanControls(this.deps.doc, this.activeRules());
    };
    this.observer = new MutationObserver(() => {
      if (!this.scanTimer) this.scanTimer = setTimeout(run, 400);
    });
    const start = () => {
      this.observer!.observe(this.deps.doc.documentElement, { childList: true, subtree: true });
      run();
    };
    if (this.deps.doc.documentElement) start();
  }

  detectedControls() {
    return { ...this.counts };
  }

  private toGuardEvent(e: Event, target: Element): GuardEvent | null {
    switch (e.type) {
      case 'dblclick':
        return { kind: 'dblclick', target };
      case 'submit':
        return { kind: 'submit', target };
      case 'keydown': {
        const k = e as KeyboardEvent;
        const control = closestControl(target);
        // role="button" 같은 비표준 컨트롤은 사이트가 Enter/Space를 직접 처리한다
        if (control && (k.key === 'Enter' || k.key === ' ')) return { kind: 'activate', target };
        return { kind: 'key', target, key: k.key, shiftKey: k.shiftKey, isComposing: k.isComposing };
      }
      default:
        return { kind: 'activate', target };
    }
  }

  private handle(e: Event) {
    const path = e.composedPath();
    if (path.some((n) => (n as Element).id === DIALOG_HOST_ID)) return; // 우리 안내 창
    if (this.replaying) return;
    const target = (path[0] ?? e.target) as Element | null;
    if (!target || typeof (target as Element).closest !== 'function') return;

    const rules = this.activeRules();
    if (!rules.length) return;

    // 두 번 탭을 막은 직후: 그 두 번째 탭에서 이어지는 입력(touchend·mouse·click·dblclick)을 사이트에 넘기지 않는다
    if (this.now() < this.swallowUntil && e.type !== 'keydown' && e.type !== 'submit') {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.type === 'touchstart') return this.onTouchStart(e as TouchEvent, target, rules);
    if (e.type === 'touchend' && this.onTouchEnd(e as TouchEvent, target, rules)) return;

    const ge = this.toGuardEvent(e, target);
    if (!ge) return;
    let hit = detect(ge, rules);
    // 보호 컨트롤 위의 더블클릭은 클릭 두 번으로 이미 막혔다 — 조용히 삼킨다
    const swallowOnly = !hit && e.type === 'dblclick' && detect({ kind: 'activate', target }, rules);
    if (!hit && !swallowOnly) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (swallowOnly || !hit) return;
    if ((SILENT as readonly string[]).includes(e.type) || isDialogOpen()) return;
    void this.prompt(hit);
  }

  /**
   * 휴대폰 터치 시작.
   * - 직전 탭과 가까운 시간·위치의 두 번째 탭이 보호 대상(사진 두 번 탭 좋아요, DM 메시지 두 번 탭 반응)이면 여기서 막는다.
   *   휴대폰 Instagram은 dblclick 이벤트 대신 탭 두 번을 직접 세기 때문.
   * - 보호 컨트롤 위의 터치는 사이트에 숨기되 preventDefault 하지 않는다 → 버튼 위에서 시작한 스크롤도 그대로 된다.
   */
  private onTouchStart(e: TouchEvent, target: Element, rules: InteractionRule[]) {
    const t = e.touches?.[0];
    if (!t || e.touches.length > 1) {
      this.touchStart = null; // 두 손가락(확대 등)은 건드리지 않는다
      return;
    }
    const prev = this.lastTap;
    if (prev && this.now() - prev.at < DOUBLE_TAP_MS && Math.hypot(t.clientX - prev.x, t.clientY - prev.y) < DOUBLE_TAP_PX) {
      const hit = detect({ kind: 'dblclick', target }, rules);
      if (hit) {
        this.lastTap = null;
        this.touchStart = null;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.swallowUntil = this.now() + 700;
        if (!isDialogOpen()) void this.prompt(hit);
        return;
      }
    }
    this.touchStart = { x: t.clientX, y: t.clientY };
    if (detect({ kind: 'activate', target }, rules)) e.stopImmediatePropagation();
  }

  /** 터치 끝: 탭이었는지 기록하고, 스크롤이었으면 안내 없이 넘긴다(true = 처리 끝) */
  private onTouchEnd(e: TouchEvent, target: Element, rules: InteractionRule[]): boolean {
    const start = this.touchStart;
    this.touchStart = null;
    const t = e.changedTouches?.[0];
    if (!t || !start) return false;
    const moved = Math.hypot(t.clientX - start.x, t.clientY - start.y) > TAP_SLOP_PX;
    if (!moved) {
      this.lastTap = { at: this.now(), x: t.clientX, y: t.clientY };
      return false; // 탭 → 아래의 보통 처리(보호 컨트롤이면 막고 안내)
    }
    this.lastTap = null;
    // 스크롤이었다: 브라우저가 click 을 만들지 않으니 안내 창도 띄우지 않는다. 사이트에는 여전히 숨긴다.
    if (detect({ kind: 'activate', target }, rules)) e.stopImmediatePropagation();
    return true;
  }

  private settle(target: ProtectionState) {
    const m = this.machine;
    if (m.state === target) return;
    if (m.state !== 'PROTECTED' && m.can('PROTECTED')) m.to('PROTECTED');
    if (m.state !== target && m.can(target)) m.to(target);
  }

  private record(d: Detection, outcome: Outcome) {
    this.log.push({ at: this.now(), ruleId: d.rule.id, action: d.rule.action, outcome });
    if (this.log.length > 50) this.log.shift();
  }

  async prompt(d: Detection): Promise<Outcome> {
    const pref = this.deps.getPref();
    const copy = COPY[d.rule.action];
    const strict = pref.protectionMode === 'strict';
    const canReplay = !strict && !!d.rule.replay;
    const buttons: DialogButton[] = [{ id: 'cancel', label: '취소' }];
    let body = copy.body;
    if (strict) {
      body = `${copy.body} 엄격 모드라서 설정을 바꾸기 전까지 막아요.`;
    } else if (canReplay) {
      buttons.push({ id: 'allow', label: d.rule.action === 'highlight_open' || d.rule.action === 'story_open' ? '계속 열기' : '이번 한 번 허용', primary: true });
    } else {
      body = `${copy.body} 이 방식(더블클릭·단축키 등)은 안전하게 다시 실행할 수 없어서, 진행하려면 보호를 잠시 멈춰야 해요.`;
      buttons.push({ id: 'suspend', label: '10분간 보호 중지' });
    }
    buttons.push({ id: 'settings', label: '보호 설정' });

    this.settle(strict ? 'ACTION_BLOCKED' : 'AWAITING_CONFIRMATION');
    const title =
      d.rule.action === 'highlight_open' ? '하이라이트 열람 안내' : strict ? `${copy.name} 차단됨` : `${copy.name} 확인`;
    const choice = await showDialog(this.deps.doc, { title, body, note: copy.note, buttons });

    let outcome: Outcome;
    if (choice === 'allow' && d.rule.replay) {
      this.settle('TEMPORARILY_ALLOWED');
      this.replaying = true;
      let ok = false;
      try {
        ok = d.rule.replay(d.control);
      } catch {
        ok = false;
      } finally {
        this.replaying = false;
      }
      outcome = ok ? 'allowed_once' : 'replay_failed';
      if (!ok) {
        const again = await showDialog(this.deps.doc, {
          title: '다시 실행하지 못했어요',
          body: '원래 동작을 안전하게 다시 실행할 버튼을 찾지 못했어요. 진행하려면 보호를 잠시 멈추고 직접 해 주세요.',
          buttons: [
            { id: 'cancel', label: '취소' },
            { id: 'suspend', label: '10분간 보호 중지', primary: true },
          ],
        });
        if (again === 'suspend') await this.deps.suspend(10);
      }
    } else if (choice === 'suspend') {
      await this.deps.suspend(10);
      outcome = 'suspended';
    } else if (choice === 'settings') {
      this.deps.openSettings();
      outcome = 'settings';
    } else {
      outcome = strict ? 'blocked' : 'cancelled';
    }
    this.settle('PROTECTED');
    this.record(d, outcome);
    return outcome;
  }
}
