'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Bookmark, Conversation, Message } from '@recall/core';
import { Button, Empty, PageTitle, PlatformBadge } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import { bumpData, getService, useDataVersion } from '@/lib/recall';

interface Row {
  b: Bookmark;
  conv?: Conversation;
  msg?: Message;
}

export default function BookmarksPage() {
  const version = useDataVersion();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    (async () => {
      const svc = await getService();
      const bms = await svc.listBookmarks();
      const cache = new Map<string, Message[]>();
      const out: Row[] = [];
      for (const b of bms) {
        const conv = await svc.getConversation(b.conversationId);
        if (!cache.has(b.conversationId)) cache.set(b.conversationId, await svc.getMessages(b.conversationId));
        out.push({ b, conv, msg: cache.get(b.conversationId)!.find((m) => m.id === b.messageId) });
      }
      setRows(out);
    })();
  }, [version]);

  return (
    <div>
      <PageTitle title="북마크" sub="이 브라우저에만 저장돼요." />
      {rows === null ? (
        <p className="text-sm text-muted">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <Empty>저장한 메시지가 없어요. 검색 결과나 뷰어에서 ☆를 눌러 저장하세요.</Empty>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ b, conv, msg }) => (
            <li key={b.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{conv?.title ?? '삭제된 대화'}</span>
                {conv && <PlatformBadge platform={conv.platform} />}
                <span className="text-xs text-muted">{b.folderName}</span>
                <Button
                  variant="ghost"
                  className="ml-auto"
                  onClick={async () => {
                    await (await getService()).removeBookmark(b.id);
                    bumpData();
                  }}
                >
                  삭제
                </Button>
              </div>
              {msg && (
                <Link
                  href={`/conversations/view?id=${encodeURIComponent(b.conversationId)}&m=${encodeURIComponent(msg.id)}`}
                  className="mt-2 block rounded-lg bg-paper px-3 py-2 hover:ring-1 hover:ring-accent"
                >
                  <p className="text-xs text-muted">{fmtDateTime(msg.sentAt)}</p>
                  <p className="whitespace-pre-wrap text-[15px]">{msg.text}</p>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
