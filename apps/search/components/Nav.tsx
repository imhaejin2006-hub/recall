'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ModelStatusPill } from './ModelStatus';

/** 두 제품: Recall(대화 맥락 검색) / Recall Guard(Instagram 실수 방지) */
const products = [
  { id: 'recall', href: '/search', label: 'Recall', sub: '대화 검색' },
  { id: 'guard', href: '/guard', label: 'Recall Guard', sub: '인스타 보호' },
] as const;

const recallItems = [
  { href: '/search', label: '대화 검색' },
  { href: '/conversations', label: '대화 목록' },
  { href: '/bookmarks', label: '북마크' },
  { href: '/data', label: '데이터 관리' },
];

const isActive = (path: string, href: string) => path === href || path.startsWith(href + '/') || path === href.replace(/\/$/, '');

export function Nav() {
  const path = usePathname();
  const section = isActive(path, '/guard') ? 'guard' : 'recall';
  return (
    <nav className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur" aria-label="주 메뉴">
      {/* 1줄: 제품 선택 */}
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 pt-3">
        <div role="tablist" aria-label="제품" className="flex rounded-xl bg-line/60 p-1">
          {products.map((p) => {
            const on = section === p.id;
            return (
              <Link
                key={p.id}
                href={p.href}
                role="tab"
                aria-selected={on}
                className={`rounded-lg px-3 py-1.5 text-sm leading-tight ${on ? 'bg-card font-bold text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
              >
                {p.label}
                <span className={`ml-1.5 text-xs font-normal ${on ? 'text-muted' : 'opacity-80'}`}>{p.sub}</span>
              </Link>
            );
          })}
        </div>
        {section === 'recall' && (
          <div className="ml-auto hidden sm:block">
            <ModelStatusPill />
          </div>
        )}
      </div>
      {/* 2줄: 선택한 제품의 메뉴 (휴대폰은 가로 스크롤) */}
      {section === 'recall' ? (
        <div className="mx-auto flex max-w-5xl items-center gap-x-1 overflow-x-auto px-4 py-2 whitespace-nowrap [scrollbar-width:none]">
          {recallItems.map((it) => {
            const active = isActive(path, it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className={`rounded-lg px-2.5 py-1 text-sm ${active ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}
              >
                {it.label}
              </Link>
            );
          })}
          <div className="ml-auto pl-2 sm:hidden">
            <ModelStatusPill />
          </div>
        </div>
      ) : (
        <p className="mx-auto max-w-5xl px-4 py-2.5 text-sm text-muted">Instagram에서 실수로 누르기 전에 한 번 더 물어봐요.</p>
      )}
    </nav>
  );
}
