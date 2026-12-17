'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Conversation, Participant, Platform, SearchFilters, SearchWithContext } from '@recall/core';
import { ResultCard } from '@/components/ResultCard';
import { Button, Empty, PageTitle } from '@/components/ui';
import { PLATFORM_LABEL } from '@/lib/format';
import { getEmbedder, getService, useDataVersion, useIndexProgress } from '@/lib/recall';
import { SemanticOptIn } from '@/components/SemanticOptIn';

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const version = useDataVersion();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [platform, setPlatform] = useState<Platform | ''>('');
  const [participant, setParticipant] = useState('');
  const [conversation, setConversation] = useState(params.get('c') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<SearchWithContext | null>(null);
  const [participants, setParticipants] = useState<Map<string, Participant>>(new Map());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [lastImport, setLastImport] = useState<number | null>(null);
  const indexing = useIndexProgress();

  useEffect(() => {
    (async () => {
      const svc = await getService();
      setParticipants(await svc.getParticipants());
      const convs = await svc.listConversations();
      setConversations(convs);
      setLastImport(convs.length ? Math.max(...convs.map((c) => c.lastImportedAt)) : null);
    })();
    void getEmbedder(); // 모델을 미리 준비
  }, [version]);

  useEffect(() => {
    if (params.get('q')) void run(params.get('q')!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(q = query) {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const svc = await getService();
      const embedder = await getEmbedder();
      const filters: SearchFilters = {
        platforms: platform ? [platform] : undefined,
        participantIds: participant ? [participant] : undefined,
        conversationIds: conversation ? [conversation] : undefined,
        from: from ? new Date(from + 'T00:00').getTime() : undefined,
        to: to ? new Date(to + 'T23:59:59').getTime() : undefined,
      };
      setRes(await svc.search(q, { embedder, filters, limit: 10 }));
      router.replace(`/search?q=${encodeURIComponent(q)}`, { scroll: false });
    } finally {
      setBusy(false);
    }
  }

  const people = [...participants.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, 'ko'));

  return (
    <div>
      <PageTitle
        title="대화 검색"
        sub="정확한 단어가 기억나지 않아도 괜찮아요. 기억나는 상황·사람·시기를 문장으로 적어 보세요."
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        className="space-y-3"
        role="search"
      >
        <label htmlFor="q" className="sr-only">
          검색어
        </label>
        <textarea
          id="q"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void run();
            }
          }}
          rows={2}
          enterKeyHint="search"
          placeholder="기억나는 대화를 설명해 주세요 — 예: 여행 계획하면서 숙박비 때문에 의견이 갈렸던 대화"
          className="w-full resize-none rounded-2xl border border-line bg-card px-4 py-3 text-lg shadow-sm outline-none focus:border-accent"
        />
        <fieldset className="grid grid-cols-2 gap-3 text-sm sm:flex sm:flex-wrap sm:items-end">
          <legend className="sr-only">필터 (선택)</legend>
          <Select label="플랫폼" value={platform} onChange={(v) => setPlatform(v as Platform | '')}>
            <option value="">전체</option>
            <option value="kakaotalk">{PLATFORM_LABEL.kakaotalk}</option>
            <option value="instagram">{PLATFORM_LABEL.instagram}</option>
            <option value="telegram">{PLATFORM_LABEL.telegram}</option>
          </Select>
          <Select label="참여자" value={participant} onChange={setParticipant}>
            <option value="">전체</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName} ({PLATFORM_LABEL[p.platform]})
              </option>
            ))}
          </Select>
          <Select label="대화방" value={conversation} onChange={setConversation}>
            <option value="">전체</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted">시작일</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="block min-h-9 w-full min-w-0 appearance-none rounded-lg border border-line bg-card px-2 py-1.5 text-base sm:text-sm" />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted">종료일</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="block min-h-9 w-full min-w-0 appearance-none rounded-lg border border-line bg-card px-2 py-1.5 text-base sm:text-sm" />
          </label>
          <Button type="submit" variant="primary" disabled={busy || !query.trim()} className="col-span-2 px-5 py-2.5 sm:ml-auto sm:py-2">
            {busy ? '찾는 중…' : '검색'}
          </Button>
        </fieldset>
      </form>

      <SemanticOptIn className="mt-3" />

      {indexing && indexing.done < indexing.total && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200" role="status">
          맥락(의미) 색인을 만드는 중이에요 — {indexing.done.toLocaleString('ko-KR')}/{indexing.total.toLocaleString('ko-KR')} (
          {Math.floor((indexing.done / indexing.total) * 100)}%). 끝나기 전에는 색인되지 않은 대화가 <b>단어 일치</b>로만 찾아져요. 이 탭을 열어 두세요.
        </p>
      )}

      <p className="mt-3 text-xs text-muted">
        가져온 기록 안에서만 찾아요{lastImport ? ` (마지막 가져오기: ${new Date(lastImport).toLocaleDateString('ko-KR')})` : ''}.
        실시간으로 동기화되지 않으며, 내보내기에 없는 삭제된 메시지는 찾을 수 없어요.
      </p>

      <section className="mt-6 space-y-4" aria-live="polite">
        {res && (
          <div className="flex flex-wrap gap-2 text-xs text-muted">
            <span>{res.mode === 'hybrid' ? '하이브리드 검색 (의미 + 키워드 + 메타데이터)' : '키워드 검색 (의미 검색 모델 미사용)'}</span>
            {res.queryHints.participants.length > 0 && <span>· 인식한 참여자: {res.queryHints.participants.join(', ')}</span>}
            {res.queryHints.period && <span>· 인식한 시기: {res.queryHints.period}</span>}
          </div>
        )}
        {res?.insufficientQuery && (
          <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            검색어가 짧아 결과가 정확하지 않을 수 있어요. 누구와, 언제쯤, 어떤 상황이었는지 조금 더 적어 보세요.
          </p>
        )}
        {res && res.results.length === 0 && (
          <Empty>찾은 대화가 없어요. 필터를 줄이거나 다른 표현으로 설명해 보세요.</Empty>
        )}
        {res?.results.map((r, i) => <ResultCard key={r.segment.id} r={r} rank={i + 1} participants={participants} />)}
        {!res && conversations.length === 0 && (
          <Empty>
            아직 가져온 대화가 없어요. <Link className="text-accent underline" href="/data">데이터 관리</Link>에서 내보낸 대화 파일이나 샘플 데이터를 불러오세요.
          </Empty>
        )}
      </section>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0 rounded-lg border border-line bg-card px-2 py-1.5 text-base sm:text-sm">
        {children}
      </select>
    </label>
  );
}
