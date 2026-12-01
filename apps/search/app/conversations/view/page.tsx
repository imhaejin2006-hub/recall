'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Bookmark, Conversation, Message, Participant } from '@recall/core';
import { Button, Empty, PlatformBadge, ReadOnlyBadge } from '@/components/ui';
import { fmtDate, fmtDateTime, splitByTerms } from '@/lib/format';
import { bumpData, getService, useDataVersion } from '@/lib/recall';

/**
 * 읽기 전용 대화 뷰어 (4.6, 8.6).
 * 가져온 기록만 보여주므로 원래 플랫폼에 읽음 표시·반응·메시지가 전송되지 않는다.
 * 의도적으로 입력창, 반응 버튼, 통화 버튼이 없다.
 */
export default function ViewerPage() {
  return (
    <Suspense>
      <Viewer />
    </Suspense>
  );
}

const PAGE = 60;

function Viewer() {
  const params = useSearchParams();
  const convId = params.get('id') ?? '';
  const focus = params.get('m');
  const version = useDataVersion();
  const [conv, setConv] = useState<Conversation | null | undefined>(undefined);
  const [messages, setMessages] = useState<Message[]>([]);
  const [participants, setParticipants] = useState<Map<string, Participant>>(new Map());
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [range, setRange] = useState<[number, number]>([0, PAGE]);
  const [find, setFind] = useState('');
  const [hitIdx, setHitIdx] = useState(0);
  const refs = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    (async () => {
      const svc = await getService();
      const c = await svc.getConversation(convId);
      setConv(c ?? null);
      if (!c) return;
      const msgs = await svc.getMessages(convId);
      setMessages(msgs);
      setParticipants(await svc.getParticipants());
      setBookmarks((await svc.listBookmarks()).filter((b) => b.conversationId === convId));
      const i = focus ? msgs.findIndex((m) => m.id === focus) : msgs.length - 1;
      const center = i < 0 ? msgs.length - 1 : i;
      setRange((prev) =>
        prev[0] === 0 && prev[1] === PAGE ? [Math.max(0, center - PAGE / 2), Math.min(msgs.length, center + PAGE / 2)] : prev,
      );
    })();
  }, [convId, focus, version]);

  useEffect(() => {
    if (focus) refs.current.get(focus)?.scrollIntoView({ block: 'center' });
  }, [focus, messages.length]);

  const hits = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (q.length < 1) return [];
    return messages.map((m, i) => (m.text.toLowerCase().includes(q) ? i : -1)).filter((i) => i >= 0);
  }, [find, messages]);

  function jumpTo(hit: number) {
    if (!hits.length) return;
    const k = ((hit % hits.length) + hits.length) % hits.length;
    setHitIdx(k);
    const i = hits[k]!;
    setRange(([a, b]) => [Math.min(a, Math.max(0, i - 10)), Math.max(b, Math.min(messages.length, i + 10))]);
    setTimeout(() => refs.current.get(messages[i]!.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
  }

  async function toggleBookmark(m: Message) {
    const svc = await getService();
    const existing = bookmarks.find((b) => b.messageId === m.id);
    if (existing) await svc.removeBookmark(existing.id);
    else await svc.addBookmark({ conversationId: convId, messageId: m.id });
    setBookmarks((await svc.listBookmarks()).filter((b) => b.conversationId === convId));
    bumpData();
  }

  if (conv === undefined) return <p className="text-sm text-muted">불러오는 중…</p>;
  if (conv === null) return <Empty>대화를 찾을 수 없어요. 삭제되었을 수 있어요.</Empty>;

  const name = (id: string) => participants.get(id)?.displayName ?? '알 수 없음';
  const shown = messages.slice(range[0], range[1]);
  const currentHitId = hits.length ? messages[hits[hitIdx]!]?.id : null;
  let lastDay = '';

  return (
    <div className="mx-auto max-w-3xl">
      <header className="sticky top-[57px] z-[5] -mx-4 mb-4 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/conversations" className="text-sm text-muted hover:text-ink">
            ← 목록
          </Link>
          <h1 className="text-lg font-bold">{conv.title}</h1>
          <PlatformBadge platform={conv.platform} />
          <ReadOnlyBadge />
        </div>
        <p className="mt-1 text-xs text-muted">
          {conv.participantIds.map(name).join(', ')} · {fmtDate(conv.firstMessageAt)} – {fmtDate(conv.lastMessageAt)} · 메시지{' '}
          {conv.messageCount.toLocaleString()}개 · 가져온 기록이라 원래 앱에 읽음·반응이 전달되지 않아요
        </p>
        <div className="mt-2 flex items-center gap-2" role="search">
          <input
            value={find}
            onChange={(e) => {
              setFind(e.target.value);
              setHitIdx(0);
            }}
            onKeyDown={(e) => e.key === 'Enter' && jumpTo(e.shiftKey ? hitIdx - 1 : hitIdx + (currentHitId ? 1 : 0))}
            placeholder="이 대화 안에서 찾기"
            aria-label="이 대화 안에서 찾기"
            className="w-56 rounded-lg border border-line bg-card px-2 py-1 text-sm"
          />
          <span className="text-xs tabular-nums text-muted">{find ? `${hits.length ? hitIdx + 1 : 0}/${hits.length}` : ''}</span>
          <Button onClick={() => jumpTo(hitIdx - 1)} disabled={!hits.length} aria-label="이전 결과">
            ↑
          </Button>
          <Button onClick={() => jumpTo(hitIdx + 1)} disabled={!hits.length} aria-label="다음 결과">
            ↓
          </Button>
        </div>
      </header>

      {range[0] > 0 && (
        <div className="mb-3 text-center">
          <Button onClick={() => setRange(([a, b]) => [Math.max(0, a - PAGE), b])}>이전 메시지 더 보기 ({range[0]}개 남음)</Button>
        </div>
      )}

      <ol className="space-y-1.5" aria-label="메시지">
        {shown.map((m) => {
          const day = fmtDate(m.sentAt);
          const showDay = day !== lastDay;
          lastDay = day;
          // 내보내기 파일만으로는 누가 "나"인지 알 수 없으므로 좌우 배치 대신 참여자별 색으로 구분한다.
          const alt = conv.participantIds.indexOf(m.senderId) % 2 === 1;
          const marked = bookmarks.some((b) => b.messageId === m.id);
          const isFocus = m.id === focus || m.id === currentHitId;
          return (
            <li
              key={m.id}
              ref={(el) => {
                if (el) refs.current.set(m.id, el);
              }}
            >
              {showDay && <div className="my-4 text-center text-xs text-muted">{day}</div>}
              {m.type === 'system' ? (
                <p className="text-center text-xs text-muted">{m.text}</p>
              ) : (
                <div className={"group flex items-end gap-2"}>
                  <div
                    className={`max-w-[75%] rounded-2xl px-3.5 py-2 ${alt ? 'bg-accent-soft' : 'border border-line bg-card'} ${
                      isFocus ? 'ring-2 ring-accent' : ''
                    }`}
                  >
                    <div className="mb-0.5 text-xs font-semibold text-muted">{name(m.senderId)}</div>
                    <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                      {m.type !== 'text' && m.type !== 'link' && (
                        <span className="text-muted">[{{ photo: '사진', video: '동영상', audio: '음성', file: '파일' }[m.type]}] </span>
                      )}
                      {splitByTerms(m.text, find.trim() ? [find.trim()] : []).map((p, i) =>
                        p.hit ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>,
                      )}
                    </p>
                    {m.attachment && <p className="mt-1 truncate text-xs text-muted">첨부: {m.attachment}</p>}
                  </div>
                  <div className="flex flex-col items-center text-[11px] text-muted">
                    <button
                      onClick={() => toggleBookmark(m)}
                      aria-pressed={marked}
                      aria-label={marked ? '북마크 해제' : '이 메시지 북마크'}
                      className={`${marked ? 'text-amber-500' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'} text-base`}
                    >
                      {marked ? '★' : '☆'}
                    </button>
                    <time dateTime={new Date(m.sentAt).toISOString()}>{fmtDateTime(m.sentAt).split(' ').slice(-2).join(' ')}</time>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {range[1] < messages.length && (
        <div className="mt-3 text-center">
          <Button onClick={() => setRange(([a, b]) => [a, Math.min(messages.length, b + PAGE)])}>
            이후 메시지 더 보기 ({messages.length - range[1]}개 남음)
          </Button>
        </div>
      )}
      <p className="mt-8 text-center text-xs text-muted">
        여기에는 메시지 입력창, 반응, 팔로우, 통화 기능이 없어요. 가져온 시점 이후의 메시지는 보이지 않아요.
      </p>
    </div>
  );
}
