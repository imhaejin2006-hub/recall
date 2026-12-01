/**
 * 경고·확인 창 (8.8, 8.9). 페이지 스타일과 섞이지 않도록 Shadow DOM 안에 그린다.
 * 기본 초점은 "취소" — Enter를 눌러도 실수로 진행되지 않는다.
 */
export interface DialogButton {
  id: string;
  label: string;
  primary?: boolean;
}

export interface DialogOptions {
  title: string;
  body: string;
  note?: string;
  buttons: DialogButton[];
}

export const DIALOG_HOST_ID = 'recall-guard-dialog';

const CSS = `
:host { all: initial; }
.backdrop { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; padding: 16px; font: 14px/1.5 system-ui, -apple-system, 'Apple SD Gothic Neo', sans-serif; }
.card { --ink:#1d1d1f; --muted:#5f5f66; --bg:#fff; --line:#e4e2dc; --accent:#3d5afe; --accent-ink:#fff;
  background: var(--bg); color: var(--ink); border-radius: 14px; max-width: 380px; width: 100%; padding: 18px 18px 14px; box-shadow: 0 10px 40px rgba(0,0,0,.3); }
@media (prefers-color-scheme: dark) { .card { --ink:#ececf0; --muted:#a3a3ad; --bg:#1f1f24; --line:#34343c; --accent:#8c9eff; --accent-ink:#111; } }
.badge { font-size: 12px; font-weight: 600; color: var(--muted); letter-spacing: .02em; }
h2 { font-size: 16px; margin: 4px 0 6px; }
p { margin: 0 0 8px; }
.note { color: var(--muted); font-size: 12px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 12px; }
button { font: inherit; border: 1px solid var(--line); background: transparent; color: var(--ink); border-radius: 9px; padding: 7px 12px; cursor: pointer; }
button.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); font-weight: 600; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

let current: { host: HTMLElement; resolve: (id: string) => void } | null = null;

export function isDialogOpen() {
  return current !== null;
}

export function closeDialog(id = 'cancel') {
  if (!current) return;
  const { host, resolve } = current;
  current = null;
  host.remove();
  resolve(id);
}

export function showDialog(doc: Document, opts: DialogOptions): Promise<string> {
  closeDialog();
  return new Promise((resolve) => {
    const host = doc.createElement('div');
    host.id = DIALOG_HOST_ID;
    const root = host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    const backdrop = doc.createElement('div');
    backdrop.className = 'backdrop';
    const card = doc.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'rg-title');
    card.setAttribute('aria-describedby', 'rg-body');

    const badge = doc.createElement('div');
    badge.className = 'badge';
    badge.textContent = '🛡 Recall Guard';
    const h = doc.createElement('h2');
    h.id = 'rg-title';
    h.textContent = opts.title;
    const p = doc.createElement('p');
    p.id = 'rg-body';
    p.textContent = opts.body;
    card.append(badge, h, p);
    if (opts.note) {
      const n = doc.createElement('p');
      n.className = 'note';
      n.textContent = opts.note;
      card.append(n);
    }
    const row = doc.createElement('div');
    row.className = 'row';
    for (const b of opts.buttons) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.dataset.id = b.id;
      btn.textContent = b.label;
      if (b.primary) btn.className = 'primary';
      btn.addEventListener('click', () => closeDialog(b.id));
      row.append(btn);
    }
    card.append(row);
    backdrop.append(card);
    root.append(style, backdrop);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeDialog('cancel');
    });
    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDialog('cancel');
      e.stopPropagation();
    });

    current = { host, resolve };
    doc.documentElement.append(host);
    (row.querySelector('[data-id="cancel"]') as HTMLButtonElement | null)?.focus();
  });
}
