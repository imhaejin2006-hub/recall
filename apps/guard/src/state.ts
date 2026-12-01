/** 보호 브라우징 상태 머신 (제안서 7.4) */
export type ProtectionState =
  | 'DISABLED'
  | 'PROTECTED'
  | 'ACTION_BLOCKED'
  | 'AWAITING_CONFIRMATION'
  | 'TEMPORARILY_ALLOWED'
  | 'UNSUPPORTED';

export const PROTECTION_TRANSITIONS: Record<ProtectionState, ProtectionState[]> = {
  DISABLED: ['PROTECTED'],
  PROTECTED: ['DISABLED', 'ACTION_BLOCKED', 'AWAITING_CONFIRMATION', 'UNSUPPORTED'],
  ACTION_BLOCKED: ['PROTECTED'],
  AWAITING_CONFIRMATION: ['TEMPORARILY_ALLOWED', 'PROTECTED'],
  TEMPORARILY_ALLOWED: ['PROTECTED'],
  UNSUPPORTED: ['PROTECTED'],
};

export class ProtectionStateMachine {
  private _state: ProtectionState;
  private readonly listeners = new Set<(s: ProtectionState, prev: ProtectionState) => void>();

  constructor(initial: ProtectionState = 'DISABLED') {
    this._state = initial;
  }

  get state() {
    return this._state;
  }

  can(next: ProtectionState) {
    return PROTECTION_TRANSITIONS[this._state].includes(next);
  }

  to(next: ProtectionState) {
    if (!this.can(next)) throw new Error(`허용되지 않은 보호 상태 전이: ${this._state} → ${next}`);
    const prev = this._state;
    this._state = next;
    this.listeners.forEach((l) => l(next, prev));
  }

  onChange(l: (s: ProtectionState, prev: ProtectionState) => void) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
