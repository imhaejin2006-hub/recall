import type { ImportStatus } from './types';

/** 대화 가져오기 상태 머신 (제안서 7.2) */
export const IMPORT_TRANSITIONS: Record<ImportStatus, ImportStatus[]> = {
  EMPTY: ['VALIDATING'],
  VALIDATING: ['PARSING', 'ERROR'],
  PARSING: ['INDEXING', 'ERROR'],
  INDEXING: ['READY', 'ERROR'],
  READY: ['VALIDATING', 'DELETED'],
  ERROR: ['VALIDATING'],
  DELETED: [],
};

export class ImportStateMachine {
  private _state: ImportStatus;
  readonly history: ImportStatus[];

  constructor(initial: ImportStatus = 'EMPTY') {
    this._state = initial;
    this.history = [initial];
  }

  get state(): ImportStatus {
    return this._state;
  }

  can(next: ImportStatus): boolean {
    return IMPORT_TRANSITIONS[this._state].includes(next);
  }

  to(next: ImportStatus): ImportStatus {
    if (!this.can(next)) throw new Error(`허용되지 않은 상태 전이: ${this._state} → ${next}`);
    this._state = next;
    this.history.push(next);
    return next;
  }
}
