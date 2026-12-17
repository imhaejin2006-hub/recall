'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ModelStatusPill } from './ModelStatus';

const items = [
  { href: '/', label: '홈' },
  { href: '/search', label: '대화 검색' },
  { href: '/conversations', label: '대화 목록' },
  { href: '/bookmarks', label: '북마크' },
  { href: '/data', label: '데이터 관리' },
  { href: '/guard', label: '보호 설정' },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur" aria-label="주 메뉴">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 pt-3 sm:hidden">
        <Link href="/" className="text-lg font-extrabold tracking-tight">
          Recall
        </Link>
        <div className="ml-auto">
          <ModelStatusPill />
        </div>
      </div>
      {/* 휴대폰: 메뉴를 한 줄 가로 스크롤로 */}
      <div className="mx-auto flex max-w-5xl items-center gap-x-1 overflow-x-auto px-4 py-2 whitespace-nowrap [scrollbar-width:none] sm:flex-wrap sm:gap-y-2 sm:py-3">
        <Link href="/" className="mr-3 hidden text-lg font-extrabold tracking-tight sm:inline">
          Recall
        </Link>
        {items.slice(1).map((it) => {
          const active = path === it.href || (it.href !== '/' && path.startsWith(it.href));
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
        <div className="ml-auto hidden sm:block">
          <ModelStatusPill />
        </div>
      </div>
    </nav>
  );
}
