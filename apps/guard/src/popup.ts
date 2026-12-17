import { ACTION_LABEL, INTERACTION_ACTIONS, loadPreference, savePreference, type ActionType, type ProtectionPreference } from './settings';
import { computeStatus, type ProtectionStatus } from './status';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface PageReport {
  detected: Partial<Record<ActionType, number>>;
  recent: { action: ActionType; outcome: string }[];
  rulesetVersion: string;
}

const SHORT: Record<ActionType, string> = {
  like: '좋아요',
  follow: '팔로우',
  dm_reaction: 'DM 반응',
  send_message: '보내기',
  comment: '댓글',
  story_open: '스토리',
  highlight_open: '하이라이트',
};
const OUTCOME: Record<string, string> = {
  blocked: '막음',
  cancelled: '취소함',
  allowed_once: '한 번 허용',
  suspended: '보호 중지',
  settings: '설정 열기',
  replay_failed: '다시 실행 실패',
};

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let url: URL | null = null;
  try {
    url = tab?.url ? new URL(tab.url) : null;
  } catch {
    url = null;
  }
  // 설정 페이지(옵션 탭)로 열렸을 때는 현재 탭이 확장 자신이다
  // (chrome-extension: / moz-extension: / safari-web-extension:)
  if (url?.protocol.endsWith('-extension:')) return { id: undefined, url: null, options: true };
  return { id: tab?.id, url, options: false };
}

async function pageReport(tabId: number | undefined): Promise<PageReport | null> {
  if (tabId === undefined) return null;
  try {
    return (await chrome.tabs.sendMessage(tabId, { type: 'recall-guard:get-status' })) as PageReport;
  } catch {
    return null; // 콘텐츠 스크립트가 없는 페이지 (확장 설치 전에 열린 탭 등)
  }
}

const list = (as: ActionType[]) => (as.length ? as.map((a) => SHORT[a]).join(', ') : '없음');

function renderStatus(s: ProtectionStatus, report: PageReport | null) {
  $('status').dataset.kind = s.kind;
  $('status-label').textContent = s.label;
  $('status-detail').textContent = s.detail;
  const lines: string[] = [];
  if (s.protectedActions.length) {
    lines.push(`가로채는 동작: ${list(s.protectedActions)}`);
    lines.push(`실제 사이트 검증: ${list(s.verifiedActions)}`);
  }
  if (s.unprotectedActions.length && s.kind !== 'off' && s.kind !== 'suspended') lines.push(`규칙 없음: ${list(s.unprotectedActions)}`);
  if (report) {
    const found = Object.entries(report.detected) as [ActionType, number][];
    lines.push(`이 화면에서 찾은 컨트롤: ${found.length ? found.map(([a, n]) => `${SHORT[a]} ${n}`).join(' · ') : '없음'}`);
    if (report.recent.length) lines.push(`최근: ${report.recent.map((r) => `${SHORT[r.action]} ${OUTCOME[r.outcome] ?? r.outcome}`).join(', ')}`);
    $('version').textContent = `규칙 ${report.rulesetVersion}`;
  }
  $('status-extra').textContent = lines.join('\n');
}

const INSTAGRAM = { origins: ['https://www.instagram.com/*'] };

/** Firefox(MV3)·Safari는 사이트 접근 권한을 사용자가 따로 허용할 수 있다 — 없으면 허용 버튼을 보여준다 */
async function checkHostPermission() {
  try {
    if (await chrome.permissions.contains(INSTAGRAM)) return;
  } catch {
    return; // 권한 API가 없는 환경
  }
  $('perm').hidden = false;
  $('grant').onclick = async () => {
    if (await chrome.permissions.request(INSTAGRAM)) $('perm').hidden = true;
  };
}

async function main() {
  void checkHostPermission();
  let pref = await loadPreference();
  const tab = await activeTab();
  $('site').textContent = tab.options ? '설정 페이지 (Instagram 기준 상태)' : (tab.url?.hostname ?? '지원하지 않는 페이지');
  const report = await pageReport(tab.id);

  const actions = $('actions');
  for (const a of INTERACTION_ACTIONS) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = a;
    box.dataset.action = a;
    label.append(box, ` ${ACTION_LABEL[a]}`);
    actions.append(label);
  }

  const render = () => {
    $<HTMLInputElement>('enabled').checked = pref.protectionEnabled;
    document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => (r.checked = r.value === pref.protectionMode));
    document.querySelectorAll<HTMLInputElement>('input[data-action]').forEach((b) => (b.checked = pref.blockedActionTypes.includes(b.value as ActionType)));
    $<HTMLInputElement>('story').checked = pref.storyProtectionEnabled;
    $<HTMLInputElement>('highlight').checked = pref.highlightWarningEnabled;
    const suspended = pref.suspendedUntil !== null && pref.suspendedUntil > Date.now();
    $('suspend').textContent = suspended ? '일시 중지 풀기' : '10분간 일시 중지';
    renderStatus(computeStatus(pref, tab.options ? new URL('https://www.instagram.com/') : tab.url), report);
  };

  const update = async (patch: Partial<ProtectionPreference>) => {
    pref = await savePreference({ ...pref, ...patch });
    render();
  };

  $('enabled').addEventListener('change', (e) => update({ protectionEnabled: (e.target as HTMLInputElement).checked, suspendedUntil: null }));
  document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) =>
    r.addEventListener('change', () => update({ protectionMode: r.value as ProtectionPreference['protectionMode'] })),
  );
  actions.addEventListener('change', () =>
    update({
      blockedActionTypes: [...document.querySelectorAll<HTMLInputElement>('input[data-action]:checked')].map((b) => b.value as ActionType),
    }),
  );
  $('story').addEventListener('change', (e) => update({ storyProtectionEnabled: (e.target as HTMLInputElement).checked }));
  $('highlight').addEventListener('change', (e) => update({ highlightWarningEnabled: (e.target as HTMLInputElement).checked }));
  $('suspend').addEventListener('click', () => {
    const suspended = pref.suspendedUntil !== null && pref.suspendedUntil > Date.now();
    void update({ suspendedUntil: suspended ? null : Date.now() + 10 * 60_000 });
  });

  render();
}

void main();
