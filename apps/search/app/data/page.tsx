'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Conversation, DataSource, ImportFile, ImportProgress, ImportReport, ImportStatus } from '@recall/core';
import { Button, Card, Empty, PageTitle, PlatformBadge } from '@/components/ui';
import { asset } from '@/lib/base';
import { fmtBytes, fmtDateTime } from '@/lib/format';
import {
  bumpData,
  getEmbedder,
  getService,
  indexInBackground,
  semanticEnabled,
  setSemanticEnabled,
  useDataVersion,
  useModelStatus,
} from '@/lib/recall';

const STEPS: ImportStatus[] = ['VALIDATING', 'PARSING', 'INDEXING', 'READY'];
const STEP_LABEL: Partial<Record<ImportStatus, string>> = {
  VALIDATING: '파일 확인',
  PARSING: '메시지 추출',
  INDEXING: '색인 생성',
  READY: '검색 가능',
  ERROR: '오류',
};

type Stats = Awaited<ReturnType<Awaited<ReturnType<typeof getService>>['stats']>>;

export default function DataPage() {
  const version = useDataVersion();
  const model = useModelStatus();
  const [sources, setSources] = useState<DataSource[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [semantic, setSemantic] = useState(true);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setSemantic(semanticEnabled()), []);

  // 휴대폰 공유 시트(Android, 홈 화면에 추가한 Recall)로 받은 파일 — 서비스 워커가 잠깐 넣어 둔 것을 가져오고 바로 지운다
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('shared') || !('caches' in window)) return;
    (async () => {
      const cache = await caches.open('recall-share');
      const index = await cache.match(asset('/__shared/index.json')).then((r) => r?.json() as Promise<{ key: string; name: string }[]> | undefined);
      const files: ImportFile[] = [];
      for (const it of index ?? []) {
        const r = await cache.match(it.key);
        if (r) files.push({ name: it.name, data: new Uint8Array(await r.arrayBuffer()) });
      }
      await caches.delete('recall-share');
      history.replaceState(null, '', location.pathname);
      if (files.length) await importFiles(files, files.map((f) => f.name).join(', ') + ' (공유로 받음)');
      else setProgress({ status: 'ERROR', detail: '공유된 파일을 찾지 못했어요. "파일 선택"으로 다시 올려 주세요.' });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    (async () => {
      const svc = await getService();
      setSources(await svc.listSources());
      setConvs(await svc.listConversations());
      setStats(await svc.stats());
    })();
  }, [version]);

  async function importFiles(files: ImportFile[], archiveName?: string) {
    setReport(null);
    const svc = await getService();
    // 모델 로딩을 기다리지 않고 먼저 가져온다 → 키워드 검색은 바로 가능, 의미 색인은 이어서 생성
    const r = await svc.importFiles(files, { onProgress: setProgress, archiveName });
    setReport(r);
    bumpData();
    if (r.source.importStatus === 'READY') {
      await indexInBackground((done, total) =>
        setProgress({ status: 'INDEXING', detail: '의미 검색 색인 생성 중(백그라운드)', done, total }),
      );
      setProgress({ status: 'READY', detail: '검색할 준비가 됐어요' });
    }
  }

  async function onPick(list: FileList | null) {
    if (!list?.length) return;
    const files = await Promise.all(
      [...list].map(async (f) => ({ name: f.webkitRelativePath || f.name, data: new Uint8Array(await f.arrayBuffer()) })),
    );
    await importFiles(files, [...list].map((f) => f.name).join(', '));
  }

  async function loadSamples() {
    const names: string[] = await fetch(asset('/samples/manifest.json')).then((r) => r.json());
    const files = await Promise.all(
      names.map(async (n) => {
        const buf: ArrayBuffer = await (await fetch(asset(`/samples/${n}`))).arrayBuffer();
        return { name: n, data: new Uint8Array(buf) };
      }),
    );
    await importFiles(files, '합성 샘플 데이터');
  }

  async function del(kind: 'source' | 'conv' | 'all', id?: string, label?: string) {
    const msg =
      kind === 'all'
        ? '가져온 모든 대화, 검색 색인, 임베딩, 북마크를 이 브라우저에서 영구 삭제할까요? 되돌릴 수 없어요.'
        : `"${label}"${kind === 'source' ? ' 아카이브' : ' 대화'}와 관련 색인·임베딩·북마크를 영구 삭제할까요? 되돌릴 수 없어요.`;
    if (!confirm(msg)) return;
    const svc = await getService();
    if (kind === 'all') await svc.deleteAll();
    else if (kind === 'source') await svc.deleteSource(id!);
    else await svc.deleteConversation(id!);
    setReport(null);
    setProgress(null);
    bumpData();
  }

  const busy = progress && progress.status !== 'READY' && progress.status !== 'ERROR';

  return (
    <div className="space-y-6">
      <PageTitle
        title="데이터 관리"
        sub="대화 파일은 이 브라우저 안에서만 읽고 저장해요. 서버로 보내지 않고, SNS 비밀번호도 묻지 않아요."
      />

      <Card>
        <h2 className="mb-3 font-semibold">대화 가져오기</h2>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void onPick(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center ${drag ? 'border-accent bg-accent-soft' : 'border-line'}`}
        >
          <p className="text-sm">KakaoTalk TXT · Instagram JSON/HTML · Telegram result.json · ZIP 파일을 끌어다 놓거나</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => input.current?.click()} disabled={!!busy}>
              파일 선택
            </Button>
            <Button onClick={loadSamples} disabled={!!busy}>
              합성 샘플 데이터 불러오기
            </Button>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            accept=".txt,.csv,.json,.html,.htm,.zip"
            className="hidden"
            onChange={(e) => {
              void onPick(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {progress && (
          <div className="mt-4" role="status" aria-live="polite">
            <ol className="flex flex-wrap gap-2 text-xs">
              {STEPS.map((s) => {
                const cur = progress.status === 'ERROR' ? -1 : STEPS.indexOf(progress.status);
                const idx = STEPS.indexOf(s);
                const state = idx < cur || progress.status === 'READY' ? 'done' : idx === cur ? 'now' : 'todo';
                return (
                  <li
                    key={s}
                    className={`rounded-full px-2.5 py-1 ${
                      state === 'done' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : state === 'now' ? 'bg-accent text-white' : 'bg-paper text-muted'
                    }`}
                  >
                    {state === 'done' ? '✓ ' : ''}
                    {STEP_LABEL[s]}
                  </li>
                );
              })}
              {progress.status === 'ERROR' && <li className="rounded-full bg-red-100 px-2.5 py-1 text-red-700">✕ 오류</li>}
            </ol>
            <p className="mt-2 text-sm text-muted">
              {progress.detail}
              {progress.total ? ` (${progress.done}/${progress.total})` : ''}
            </p>
          </div>
        )}

        {report && (
          <div className="mt-3 rounded-xl bg-paper p-3 text-sm">
            {report.source.importStatus === 'READY' ? (
              <p>
                대화 {report.conversations}개 · 새 메시지 {report.added.toLocaleString()}개 추가
                {report.duplicates ? ` · 이미 있던 메시지 ${report.duplicates.toLocaleString()}개는 중복이라 건너뜀` : ''}.{' '}
                <Link href="/search" className="text-accent underline">
                  검색하러 가기 →
                </Link>
              </p>
            ) : (
              <p className="whitespace-pre-wrap text-red-600">가져오지 못했어요.{'\n'}{report.source.error}</p>
            )}
            {report.skipped.length > 0 && report.source.importStatus === 'READY' && (
              <ul className="mt-2 list-disc pl-5 text-xs text-muted">
                {report.skipped.map((s) => (
                  <li key={s.name}>
                    건너뜀: {s.name} — {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted">대화 내보내는 방법</summary>
          <div className="mt-2 space-y-2 text-muted">
            <p>
              <b className="text-ink">카카오톡</b> — 채팅방 → 메뉴(≡) → 설정 → <i>대화 내용 내보내기</i> → 텍스트만 저장(.txt). PC 버전은 채팅방 메뉴의
              <i> 대화 내보내기</i>를 사용해요. 최신 PC·Mac 버전은 .csv로 저장되는데, 그대로 올리면 돼요.
            </p>
            <p>
              <b className="text-ink">휴대폰에서 바로</b> — iPhone은 내보내기 공유 화면에서 <i>파일에 저장</i>한 뒤 여기서 <i>파일 선택</i>으로 골라요. Android는
              Recall을 홈 화면에 추가해 두면 공유 화면에서 <i>Recall</i>을 바로 고를 수 있어요. 파일은 이 휴대폰 안에서만 읽어요.
            </p>
            <p>
              <b className="text-ink">Instagram</b> — 설정 → 계정 센터 → <i>내 정보 다운로드</i> → 메시지 선택, 형식 JSON 또는 HTML → 받은 ZIP을 그대로 올리면
              <code> messages/inbox/…/message_N</code> 파일만 골라 읽어요.
            </p>
            <p>
              <b className="text-ink">Telegram</b> — Telegram Desktop에서 채팅방 → ⋮ → <i>채팅 기록 내보내기</i> → 형식 <i>Machine-readable JSON</i> → 생성된 <code>result.json</code>을 올려요.
            </p>
          </div>
        </details>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">의미 검색 (다국어 임베딩)</h2>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={semantic}
            onChange={async (e) => {
              setSemantic(e.target.checked);
              setSemanticEnabled(e.target.checked);
              if (e.target.checked) {
                await getEmbedder();
                await indexInBackground();
              }
            }}
          />
          <span>
            브라우저 안에서 다국어 임베딩 모델(<code>multilingual-e5-small</code>)을 실행해 의미로 검색해요. 처음 한 번 모델 파일(약 120MB)을 내려받아
            브라우저에 저장하며, <b>대화 내용은 외부로 전송되지 않아요</b>. 끄면 키워드(BM25)와 참여자·날짜 조건으로만 검색해요.
          </span>
        </label>
        <p className="mt-2 text-xs text-muted">
          상태: {model.state === 'ready' ? '준비됨' : model.state === 'loading' ? `내려받는 중 ${model.progress}%` : model.state === 'error' ? `오류 — ${model.message}` : model.state === 'off' ? '꺼짐' : '대기'}
          {stats && ` · 의미 색인 ${stats.embeddedSegments}/${stats.segments} 세그먼트`}
        </p>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">저장된 데이터</h2>
          {stats && (
            <span className="text-xs text-muted">
              대화 {stats.conversations} · 메시지 {stats.messages.toLocaleString()} · 검색 색인 약 {fmtBytes(stats.approxBytes)}
            </span>
          )}
        </div>
        {sources.length === 0 ? (
          <Empty>아직 가져온 아카이브가 없어요.</Empty>
        ) : (
          <>
            <h3 className="mb-1 text-sm font-semibold text-muted">가져온 아카이브</h3>
            <ul className="mb-4 divide-y divide-line">
              {sources.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <PlatformBadge platform={s.platform} />
                  <span className="font-medium">{s.archiveName}</span>
                  <span className="text-xs text-muted">
                    {fmtDateTime(s.importedAt)} · {STEP_LABEL[s.importStatus] ?? s.importStatus} · 새 메시지 {s.messageCount}
                  </span>
                  <Button variant="danger" className="ml-auto" onClick={() => del('source', s.id, s.archiveName)}>
                    삭제
                  </Button>
                </li>
              ))}
            </ul>
            <h3 className="mb-1 text-sm font-semibold text-muted">대화</h3>
            <ul className="divide-y divide-line">
              {convs.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <PlatformBadge platform={c.platform} />
                  <span className="font-medium">{c.title}</span>
                  <span className="text-xs text-muted">메시지 {c.messageCount}</span>
                  <Button variant="danger" className="ml-auto" onClick={() => del('conv', c.id, c.title)}>
                    삭제
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-line pt-4">
              <Button variant="danger" onClick={() => del('all')}>
                모든 데이터 영구 삭제
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
