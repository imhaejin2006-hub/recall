/**
 * Instagram Web 콘텐츠 스크립트 (document_start).
 * Phase 3 에서 캡처 단계 이벤트 가로채기(pointer/click/keyboard)를 여기에 붙인다.
 * 지금은 설정을 읽어 상태를 계산하고 팝업에 알려주기만 한다 — 아무 동작도 막지 않으므로
 * 상태는 "검증 안 됨"(UNSUPPORTED)으로 보고된다.
 */
import { computeStatus, type ProtectionStatus } from './status';
import { DEFAULT_PREFERENCE, loadPreference, PREFERENCE_KEY } from './settings';
import { ProtectionStateMachine, type ProtectionState } from './state';

const machine = new ProtectionStateMachine();
let status: ProtectionStatus = computeStatus({ ...DEFAULT_PREFERENCE, protectionEnabled: false }, null);

/** 상태 머신의 허용 전이만 거쳐 목표 상태로 이동 */
export function settle(m: ProtectionStateMachine, target: ProtectionState) {
  if (m.state === target) return;
  if (m.state !== 'PROTECTED' && m.state !== 'DISABLED') m.to('PROTECTED');
  if (m.state === 'DISABLED' && target !== 'DISABLED') m.to('PROTECTED');
  if (m.state !== target) m.to(target);
}

async function refresh() {
  const pref = await loadPreference();
  status = computeStatus(pref, new URL(location.href));
  const target: ProtectionState =
    status.kind === 'off' || status.kind === 'suspended'
      ? 'DISABLED'
      : status.kind === 'verified' || status.kind === 'partially_verified'
        ? 'PROTECTED'
        : 'UNSUPPORTED'; // 확실하지 않으면 보호 표시 금지 (7.4)
  settle(machine, target);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && PREFERENCE_KEY in changes) void refresh();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'recall-guard:get-status') reply({ status, state: machine.state, url: location.href });
  return false;
});

void refresh();
