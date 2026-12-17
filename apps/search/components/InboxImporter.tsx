'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ImportFile } from '@recall/core';
import { bumpData, getService, indexInBackground, semanticEnabled } from '@/lib/recall';

/**
 * iPhone 앱(Recall for iOS) 안에서만 동작한다.
 * 카카오톡 → 대화 내보내기 → 공유 → Recall 로 받은 파일을 앱이 기기 안 받은편지함(__inbox)에 넣어 두면,
 * 여기서 가져온 뒤 받은편지함을 비우고 곧장 검색 화면으로 보낸다.
 * 파일은 앱 안의 작은 로컬 서버(127.0.0.1)로만 오가고, 기기 밖으로 나가지 않는다.
 */

type InboxItem = { id: string; name: string };
type NativeBridge = { postMessage: (m: unknown) => void };

function nativeBridge(): NativeBridge | null {
  const w = window as unknown as { webkit?: { messageHandlers?: { recallNative?: NativeBridge } } };
  return w.webkit?.messageHandlers?.recallNative ?? null;
}

export function InboxImporter() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; tone: 'busy' | 'ok' | 'error' } | null>(null);
  const running = useRef(false);

  useEffect(() => {
    if (!nativeBridge()) return;

    async function check() {
      if (running.current) return;
      running.current = true;
      try {
        const list: InboxItem[] = await fetch('/__inbox/index.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : []));
        if (!list.length) return;
        setMsg({ text: `공유받은 대화 ${list.length}개를 가져오는 중…`, tone: 'busy' });
        const files: ImportFile[] = [];
        for (const it of list) {
          const r = await fetch(`/__inbox/files/${encodeURIComponent(it.id)}`, { cache: 'no-store' });
          if (r.ok) files.push({ name: it.name, data: new Uint8Array(await r.arrayBuffer()) });
        }
        const svc = await getService();
        const report = await svc.importFiles(files, { archiveName: files.map((f) => f.name).join(', ') + ' (공유로 받음)' });
        // 가져오기가 끝났으면(성공·실패 모두) 받은편지함의 복사본을 지운다
        await fetch('/__inbox/clear', { method: 'POST', body: JSON.stringify(list.map((x) => x.id)) });
        bumpData();
        if (report.source.importStatus === 'READY') {
          const n = report.added;
          setMsg({ text: n ? `메시지 ${n.toLocaleString('ko-KR')}개를 가져왔어요. 바로 검색해 보세요.` : '이미 가져온 대화예요. 새 메시지가 없어요.', tone: 'ok' });
          router.push('/search/');
          if (semanticEnabled()) void indexInBackground();
        } else {
          const why = report.skipped[0]?.reason ?? report.source.error ?? '알 수 없는 오류';
          setMsg({ text: `가져오지 못했어요: ${why}`, tone: 'error' });
        }
      } catch (e) {
        setMsg({ text: `가져오지 못했어요: ${(e as Error).message}`, tone: 'error' });
      } finally {
        running.current = false;
      }
    }

    void check();
    const onInbox = () => void check();
    window.addEventListener('recall-inbox', onInbox);
    nativeBridge()?.postMessage({ type: 'ready' });
    return () => window.removeEventListener('recall-inbox', onInbox);
  }, [router]);

  useEffect(() => {
    if (!msg || msg.tone === 'busy') return;
    const t = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  if (!msg) return null;
  const tone =
    msg.tone === 'error'
      ? 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200'
      : msg.tone === 'ok'
        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
        : 'bg-accent-soft text-ink';
  return (
    <div role="status" className={`mx-auto mt-3 max-w-5xl rounded-xl px-4 py-2 text-sm ${tone}`}>
      {msg.text}
    </div>
  );
}
