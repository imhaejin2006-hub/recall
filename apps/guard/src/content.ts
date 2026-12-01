/**
 * Instagram Web 콘텐츠 스크립트 (document_start).
 * 설정을 읽기 전에도 기본 설정으로 바로 보호를 시작한다 — 페이지가 먼저 반응하는 틈을 두지 않는다.
 */
import { Guard } from './interceptor';
import { RULESET_VERSION } from './rules';
import { DEFAULT_PREFERENCE, loadPreference, PREFERENCE_KEY, savePreference, type ProtectionPreference } from './settings';
import { computeStatus } from './status';

let pref: ProtectionPreference = DEFAULT_PREFERENCE;

const guard = new Guard({
  doc: document,
  win: window,
  getPref: () => pref,
  suspend: async (minutes) => {
    pref = await savePreference({ ...pref, suspendedUntil: Date.now() + minutes * 60_000 });
  },
  openSettings: () => void chrome.runtime.sendMessage({ type: 'recall-guard:open-settings' }),
});
guard.install();
guard.observe();

async function refresh() {
  pref = await loadPreference();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && PREFERENCE_KEY in changes) void refresh();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'recall-guard:get-status')
    reply({
      status: computeStatus(pref, new URL(location.href)),
      state: guard.machine.state,
      detected: guard.detectedControls(),
      recent: guard.log.slice(-5),
      rulesetVersion: RULESET_VERSION,
    });
  return false;
});

void refresh();
