import { ACTION_LABEL, ACTION_TYPES, loadPreference, savePreference, type ProtectionPreference } from './settings';
import { computeStatus, type ProtectionStatus } from './status';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function currentTabUrl(): Promise<URL | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    return tab?.url ? new URL(tab.url) : null;
  } catch {
    return null;
  }
}

function renderStatus(s: ProtectionStatus) {
  $('status').dataset.kind = s.kind;
  $('status-label').textContent = s.label;
  $('status-detail').textContent = s.detail;
}

async function main() {
  let pref = await loadPreference();
  const url = await currentTabUrl();
  $('site').textContent = url ? url.hostname : '알 수 없는 페이지';

  const actions = $('actions');
  for (const a of ACTION_TYPES) {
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
    document.querySelectorAll<HTMLInputElement>('input[data-action]').forEach((b) => (b.checked = pref.blockedActionTypes.includes(b.value as never)));
    $<HTMLInputElement>('story').checked = pref.storyProtectionEnabled;
    $<HTMLInputElement>('highlight').checked = pref.highlightWarningEnabled;
    renderStatus(computeStatus(pref, url));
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
      blockedActionTypes: [...document.querySelectorAll<HTMLInputElement>('input[data-action]:checked')].map(
        (b) => b.value as ProtectionPreference['blockedActionTypes'][number],
      ),
    }),
  );
  $('story').addEventListener('change', (e) => update({ storyProtectionEnabled: (e.target as HTMLInputElement).checked }));
  $('highlight').addEventListener('change', (e) => update({ highlightWarningEnabled: (e.target as HTMLInputElement).checked }));
  $('suspend').addEventListener('click', () => update({ suspendedUntil: Date.now() + 10 * 60_000 }));

  render();
}

void main();
