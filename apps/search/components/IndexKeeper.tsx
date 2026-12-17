'use client';

import { useEffect } from 'react';
import { indexInBackground, semanticEnabled, useDataVersion } from '@/lib/recall';

/**
 * 의미 검색이 켜져 있으면, 어느 페이지에 있든 색인이 덜 된 대화를 이어서 색인한다.
 * (예전에는 데이터 페이지에서만 돌아서, 다른 페이지로 가거나 새로고침되면 색인이 멈췄다.)
 */
export function IndexKeeper() {
  const version = useDataVersion();
  useEffect(() => {
    if (!semanticEnabled()) return;
    const t = setTimeout(() => void indexInBackground().catch(() => undefined), 1500);
    return () => clearTimeout(t);
  }, [version]);
  return null;
}
