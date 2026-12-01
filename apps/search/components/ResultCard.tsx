'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Message, Participant, ResultWithContext } from '@recall/core';
import { fmtDateTime, splitByTerms } from '@/lib/format';
import { bumpData, getService } from '@/lib/recall';
import { Button, PlatformBadge } from './ui';

const CONFIDENCE_LABEL = {
  strong: { text: '관련성 높음', cls: 'text-emerald-700 dark:text-emerald-400' },
  partial: { text: '부분적으로만 관련', cls: 'text-amber-700 dark:text-amber-400' },
  weak: { text: '관련성 낮음 — 참고용', cls: 'text-muted' },
} as const;

export function MessageLine({
  m,
  name,
  terms,
  highlighted,
}: {
  m: Message;
  name: string;
  terms: string[];
  highlighted?: boolean;
}) {
  return (
    <li className={`rounded-lg px-3 py-1.5 ${highlighted ? 'bg-accent-soft ring-1 ring-accent/30' : ''}`}>
      <div className="flex items-baseline gap-2 text-xs text-muted">
        <span className="font-semibold text-ink">{name}</span>
        <time dateTime={new Date(m.sentAt).toISOString()}>{fmtDateTime(m.sentAt)}</time>
        {highlighted && <span className="text-accent">관련 메시지</span>}
      </div>
      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
        {m.type === 'photo' || m.type === 'video' ? (
          <span className="text-muted">[{m.type === 'photo' ? '사진' : '동영상'}] </span>
        ) : null}
        {splitByTerms(m.text, terms).map((p, i) => (p.hit ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>))}
      </p>
    </li>
  );
}

export function ResultCard({
  r,
  rank,
  participants,
}: {
  r: ResultWithContext;
  rank: number;
  participants: Map<string, Participant>;
}) {
  const [before, setBefore] = useState<Message[]>([]);
  const [after, setAfter] = useState<Message[]>([]);
  const [saved, setSaved] = useState(false);
  const name = (id: string) => participants.get(id)?.displayName ?? '알 수 없음';
  const conf = CONFIDENCE_LABEL[r.confidence];
  const focusId = r.highlightMessageIds[0] ?? r.messages[0]?.id;

  async function expand(dir: 'before' | 'after') {
    const svc = await getService();
    const all = await svc.getMessages(r.conversation.id);
    const firstShown = before[0]?.id ?? r.messages[0]?.id;
    const lastShown = after[after.length - 1]?.id ?? r.messages[r.messages.length - 1]?.id;
    if (dir === 'before') {
      const i = all.findIndex((m) => m.id === firstShown);
      setBefore([...all.slice(Math.max(0, i - 5), i), ...before]);
    } else {
      const i = all.findIndex((m) => m.id === lastShown);
      setAfter([...after, ...all.slice(i + 1, i + 6)]);
    }
  }

  async function bookmark() {
    const svc = await getService();
    await svc.addBookmark({ conversationId: r.conversation.id, segmentId: r.segment.id, messageId: focusId ?? null });
    setSaved(true);
    bumpData();
  }

  return (
    <article className="rounded-2xl border border-line bg-card p-5" aria-label={`검색 결과 ${rank}`}>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted">#{rank}</span>
        <h3 className="font-semibold">{r.conversation.title}</h3>
        <PlatformBadge platform={r.conversation.platform} />
        <span className="text-xs text-muted">
          {fmtDateTime(r.segment.startTimestamp)} – {fmtDateTime(r.segment.endTimestamp)}
        </span>
        <span className="ml-auto text-right text-xs">
          <span className={conf.cls}>{conf.text}</span>
          <span className="ml-2 tabular-nums text-muted" title="의미 60% + 키워드 20% + 메타데이터 20%">
            점수 {Math.round(r.score * 100)}
          </span>
        </span>
      </header>

      {/* AI 생성 설명: 원문과 시각적으로 구분 (4.4) */}
      <aside className="mb-3 flex gap-2 rounded-xl border border-dashed border-ai/50 px-3 py-2 text-sm text-ai">
        <span aria-hidden>✦</span>
        <p>
          <span className="font-semibold">자동 생성 설명</span> · {r.explanation || '관련 근거가 약합니다'}
        </p>
      </aside>

      {before.length > 0 && (
        <ul className="opacity-70">
          {before.map((m) => (
            <MessageLine key={m.id} m={m} name={name(m.senderId)} terms={[]} />
          ))}
        </ul>
      )}
      <ul aria-label="원문 메시지">
        {r.messages.map((m) => (
          <MessageLine
            key={m.id}
            m={m}
            name={name(m.senderId)}
            terms={r.matchedTerms}
            highlighted={r.highlightMessageIds.includes(m.id)}
          />
        ))}
      </ul>
      {after.length > 0 && (
        <ul className="opacity-70">
          {after.map((m) => (
            <MessageLine key={m.id} m={m} name={name(m.senderId)} terms={[]} />
          ))}
        </ul>
      )}

      <footer className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => expand('before')}>↑ 이전 맥락</Button>
        <Button onClick={() => expand('after')}>↓ 이후 맥락</Button>
        <Link
          className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-paper"
          href={`/conversations/view?id=${encodeURIComponent(r.conversation.id)}${focusId ? `&m=${encodeURIComponent(focusId)}` : ''}`}
        >
          읽기 전용 뷰어에서 열기
        </Link>
        <Button onClick={bookmark} disabled={saved} aria-pressed={saved}>
          {saved ? '★ 저장됨' : '☆ 북마크'}
        </Button>
      </footer>
    </article>
  );
}
