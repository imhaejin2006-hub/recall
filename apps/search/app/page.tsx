'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Conversation, DataSource } from '@recall/core';
import { Card, PlatformBadge } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { getService, useDataVersion } from '@/lib/recall';

const EXAMPLES = [
  '여행 계획하면서 숙박비 때문에 의견이 갈렸던 대화',
  '학교 근처 맛집 추천받았던 거',
  'Find the conversation where we discussed breaking up',
];

export default function Home() {
  const router = useRouter();
  const version = useDataVersion();
  const [q, setQ] = useState('');
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [sources, setSources] = useState<DataSource[]>([]);
  const [bookmarks, setBookmarks] = useState(0);

  useEffect(() => {
    (async () => {
      const svc = await getService();
      setConvs(await svc.listConversations());
      setSources(await svc.listSources());
      setBookmarks((await svc.listBookmarks()).length);
    })();
  }, [version]);

  const go = (text: string) => text.trim() && router.push(`/search?q=${encodeURIComponent(text.trim())}`);
  const platforms = [...new Set(convs.map((c) => c.platform))];
  const lastImport = sources.find((s) => s.importStatus === 'READY')?.importedAt;

  return (
    <div className="space-y-8">
      <section className="pt-6 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight">기억나는 대로 찾기</h1>
        <p className="mt-2 text-muted">정확한 단어 대신 그때의 상황을 설명하면, 기기 안에서 맥락으로 대화를 찾아드려요.</p>
        <form
          className="mx-auto mt-6 flex max-w-2xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go(q);
          }}
          role="search"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="기억나는 대화를 설명해 주세요"
            aria-label="기억나는 대화를 설명해 주세요"
            className="flex-1 rounded-2xl border border-line bg-card px-4 py-3 text-lg shadow-sm outline-none focus:border-accent"
          />
          <button className="rounded-2xl bg-accent px-5 font-semibold text-white">검색</button>
        </form>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => go(e)} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-ink">
              {e}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <h2 className="text-sm font-semibold text-muted">가져온 대화</h2>
          <p className="mt-1 text-2xl font-bold">{convs.length}개</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {platforms.map((p) => (
              <PlatformBadge key={p} platform={p} />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {lastImport ? `마지막 가져오기 ${fmtDate(lastImport)} — 그 이후 메시지는 없어요` : '아직 없어요'}
          </p>
          <Link href="/data" className="mt-3 inline-block text-sm text-accent">
            데이터 관리 →
          </Link>
        </Card>
        <Card>
          <h2 className="text-sm font-semibold text-muted">북마크</h2>
          <p className="mt-1 text-2xl font-bold">{bookmarks}개</p>
          <Link href="/bookmarks" className="mt-3 inline-block text-sm text-accent">
            북마크 보기 →
          </Link>
        </Card>
        <Card>
          <h2 className="text-sm font-semibold text-muted">Safe Browsing (Recall Guard)</h2>
          <p className="mt-1 font-semibold">확장 프로그램 연결 확인 안 됨</p>
          <p className="mt-1 text-xs text-muted">Phase 3에서 Instagram Web 보호 기능이 추가돼요. 지금은 뼈대만 있어요.</p>
          <Link href="/guard" className="mt-3 inline-block text-sm text-accent">
            보호 설정 →
          </Link>
        </Card>
      </div>

      <Card className="text-sm text-muted">
        <b className="text-ink">개인정보</b> · 대화 파일은 이 브라우저(IndexedDB) 안에서만 읽고 저장돼요. 외부 AI 서비스로 보내지 않으며 SNS 비밀번호를 묻지 않아요.
        AI가 만든 설명은 원문과 구분해 표시하고, 원문에 없는 내용을 만들어내지 않아요.
      </Card>
    </div>
  );
}
