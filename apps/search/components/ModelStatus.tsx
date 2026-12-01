'use client';

import { useModelStatus } from '@/lib/recall';

export function ModelStatusPill() {
  const s = useModelStatus();
  const [text, tone] =
    s.state === 'ready'
      ? ['의미 검색 켜짐', 'text-emerald-600']
      : s.state === 'loading'
        ? [`모델 준비 중 ${s.progress}%`, 'text-amber-600']
        : s.state === 'error'
          ? ['키워드 검색만 사용 중(모델 오류)', 'text-red-600']
          : s.state === 'off'
            ? ['키워드 검색만 사용 중', 'text-muted']
            : ['의미 검색 대기', 'text-muted'];
  return (
    <span className={`text-xs ${tone}`} role="status" title="모든 검색은 이 기기 안에서 처리됩니다">
      ● {text}
    </span>
  );
}
