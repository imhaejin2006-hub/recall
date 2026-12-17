'use client';

import { useState } from 'react';

const INSTAGRAM = 'https://www.instagram.com/';

type Where =
  | { kind: 'chrome' }
  | { kind: 'desktop'; browser: string }
  | { kind: 'iphone' }
  | { kind: 'android' };

/** Recall Guard는 컴퓨터용 Chrome 확장이라, 누르는 순간 지금 브라우저를 보고 안내를 고른다 */
function detect(): Where {
  const ua = navigator.userAgent;
  const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (iphone) return { kind: 'iphone' };
  if (/Android/.test(ua)) return { kind: 'android' };
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands ?? [];
  if (brands.some((b) => b.brand === 'Google Chrome')) return { kind: 'chrome' };
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Whale\//.test(ua)
      ? '웨일'
      : /OPR\//.test(ua)
        ? 'Opera'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\//.test(ua)
            ? 'chrome-like'
            : /Safari\//.test(ua)
              ? 'Safari'
              : '이 브라우저';
  // userAgentData 가 없는 옛 Chrome
  if (browser === 'chrome-like') return brands.length ? { kind: 'desktop', browser: '이 브라우저' } : { kind: 'chrome' };
  return { kind: 'desktop', browser };
}

export function GuardOpenButton() {
  const [where, setWhere] = useState<Where | null>(null);
  const [copied, setCopied] = useState(false);

  const onClick = (e: React.MouseEvent) => {
    const w = detect();
    if (w.kind === 'chrome') return; // 그대로 새 탭에서 연다
    e.preventDefault();
    setWhere(w);
    setCopied(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <a
          href={INSTAGRAM}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClick}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          Instagram 열기 ↗
        </a>
        <span className="text-xs text-muted">새 탭에서 열려요. Recall Guard가 설치된 Chrome에서 보호돼요.</span>
      </div>

      {where && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-ink dark:border-amber-700 dark:bg-amber-950/40">
          {where.kind === 'desktop' && (
            <>
              <p className="font-semibold">지금은 {where.browser}에서 보고 있어요.</p>
              <p className="mt-1 text-muted">
                Recall Guard는 <b className="text-ink">Chrome</b>에서만 동작해요. 여기서 Instagram을 열면 보호받지 못해요. 이 페이지 주소를 복사해서 Chrome에
                붙여 넣어 주세요.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={copy} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-paper">
                  {copied ? '복사했어요 ✓' : '이 페이지 주소 복사'}
                </button>
                <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-1.5 text-sm text-muted underline">
                  보호 없이 그냥 열기
                </a>
              </div>
            </>
          )}
          {(where.kind === 'iphone' || where.kind === 'android') && (
            <>
              <p className="font-semibold">휴대폰에서는 아직 보호되지 않아요.</p>
              <p className="mt-1 text-muted">
                Recall Guard는 컴퓨터의 Chrome에서 instagram.com을 볼 때 동작해요. 휴대폰 Instagram 앱과{' '}
                {where.kind === 'iphone' ? 'iPhone 브라우저' : '휴대폰 브라우저'}에서는 실수로 누른 좋아요·팔로우를 막지 못해요.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={copy} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-paper">
                  {copied ? '복사했어요 ✓' : '컴퓨터에서 열 주소 복사'}
                </button>
                <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-1.5 text-sm text-muted underline">
                  보호 없이 그냥 열기
                </a>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
