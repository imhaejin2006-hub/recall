'use client';

import { useEffect } from 'react';
import { asset } from '@/lib/base';

/** 배포 빌드에서만 서비스 워커를 등록한다(개발 서버에서는 캐시가 수정 사항을 가리지 않도록 끔). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    // iPhone 앱(Recall for iOS) 안에서는 앱이 파일을 직접 제공하므로 서비스 워커가 필요 없다
    if ((window as unknown as { webkit?: { messageHandlers?: { recallNative?: unknown } } }).webkit?.messageHandlers?.recallNative) return;
    navigator.serviceWorker.register(asset('/sw.js'), { scope: asset('/') }).catch(() => undefined);
  }, []);
  return null;
}
