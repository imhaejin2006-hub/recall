'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Conversation, Participant } from '@recall/core';
import { Empty, PageTitle, PlatformBadge } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { getService, useDataVersion } from '@/lib/recall';

export default function ConversationsPage() {
  const version = useDataVersion();
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [people, setPeople] = useState<Map<string, Participant>>(new Map());

  useEffect(() => {
    (async () => {
      const svc = await getService();
      setConvs(await svc.listConversations());
      setPeople(await svc.getParticipants());
    })();
  }, [version]);

  return (
    <div>
      <PageTitle title="대화 목록" sub="가져온 대화를 읽기 전용으로 열어 봐요. 원래 앱에는 아무것도 전송되지 않아요." />
      {convs === null ? (
        <p className="text-sm text-muted">불러오는 중…</p>
      ) : convs.length === 0 ? (
        <Empty>
          가져온 대화가 없어요.{' '}
          <Link className="text-accent underline" href="/data">
            데이터 관리
          </Link>
          에서 시작하세요.
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {convs.map((c) => (
            <li key={c.id}>
              <Link
                href={`/conversations/view?id=${encodeURIComponent(c.id)}`}
                className="block rounded-2xl border border-line bg-card p-4 transition hover:border-accent"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{c.title}</span>
                  <PlatformBadge platform={c.platform} />
                </div>
                <p className="mt-1 text-sm text-muted">{c.participantIds.map((p) => people.get(p)?.displayName).filter(Boolean).join(', ')}</p>
                <p className="mt-1 text-xs text-muted">
                  {fmtDate(c.firstMessageAt)} – {fmtDate(c.lastMessageAt)} · 메시지 {c.messageCount.toLocaleString()}개 · 가져온 날 {fmtDate(c.lastImportedAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
