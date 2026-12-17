'use client';

import { useEffect, useState } from 'react';
import { getEmbedder, indexInBackground, semanticChoiceMade, semanticEnabled, setSemanticEnabled } from '@/lib/recall';

/**
 * 휴대폰에서는 의미 검색 모델(약 120MB)을 자동으로 받지 않는다.
 * 사용자가 직접 켜기 전까지 키워드 검색으로 동작하고, 이 안내로 켤 수 있게 한다.
 */
export function SemanticOptIn({ className = '' }: { className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(!semanticEnabled() && !semanticChoiceMade()), []);
  if (!show) return null;
  return (
    <div className={`rounded-xl border border-line bg-accent-soft px-4 py-3 text-sm ${className}`} role="note">
      <p>
        휴대폰에서는 데이터 절약을 위해 <b>키워드 검색</b>으로 시작해요. 상황 설명으로 찾는 <b>의미 검색</b>을 쓰려면 모델 파일(약 120MB)을 한 번
        내려받아야 해요. Wi-Fi에서 켜는 걸 권장해요. 대화 내용은 기기 밖으로 나가지 않아요.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white"
          onClick={async () => {
            setSemanticEnabled(true);
            setShow(false);
            await getEmbedder();
            await indexInBackground();
          }}
        >
          의미 검색 켜기
        </button>
        <button
          className="rounded-lg px-3 py-1.5 text-sm text-muted"
          onClick={() => {
            setSemanticEnabled(false);
            setShow(false);
          }}
        >
          키워드만 쓰기
        </button>
      </div>
    </div>
  );
}
