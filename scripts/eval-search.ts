/**
 * 검색 품질 평가 (제안서 14.1: 상위 5개 안에 정답이 있는 비율).
 * 합성 데이터만 사용하며, 키워드 전용(BM25) 과 하이브리드(BM25 + 다국어 임베딩)를 비교한다.
 *
 *   npm run eval            # 실제 모델(Xenova/multilingual-e5-small, 최초 1회 다운로드)
 *   npm run eval -- --keyword-only
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MODEL,
  MemoryRecordStore,
  RecallService,
  createTransformersEmbedder,
  type Embedder,
  type ImportFile,
} from '../packages/core/src/index.ts';

const root = fileURLToPath(new URL('../fixtures/synthetic/', import.meta.url));
const files: ImportFile[] = [
  'kakaotalk_pc_minji.txt',
  'kakaotalk_mobile_team.txt',
  'instagram/inbox/jiho_1029384756/message_1.json',
  'instagram/inbox/seoyeon_5647382910/message_1.html',
  'telegram/result.json',
].map((n) => ({ name: n, data: new Uint8Array(readFileSync(root + n)) }));
const queries: { query: string; expect: string }[] = JSON.parse(readFileSync(root + 'eval-queries.json', 'utf8'));

async function run(label: string, embedder: Embedder | null) {
  const svc = new RecallService(new MemoryRecordStore());
  await svc.importFiles(files, { embedder });
  let hit1 = 0;
  let hit5 = 0;
  console.log(`\n=== ${label} ===`);
  for (const q of queries) {
    const res = await svc.search(q.query, { embedder, limit: 5, highlightWithEmbeddings: 0 });
    const rank = res.results.findIndex((r) => r.messages.some((m) => m.text.includes(q.expect)));
    if (rank === 0) hit1++;
    if (rank >= 0) hit5++;
    console.log(`${rank >= 0 ? `✔ #${rank + 1}` : '✘ --'}  ${q.query}`);
  }
  const n = queries.length;
  console.log(`Top-1 ${hit1}/${n} (${((hit1 / n) * 100).toFixed(0)}%) · Top-5 ${hit5}/${n} (${((hit5 / n) * 100).toFixed(0)}%)`);
  return hit5 / n;
}

await run('키워드 전용 (BM25 + 메타데이터)', null);
if (!process.argv.includes('--keyword-only')) {
  const t = Date.now();
  const embedder = await createTransformersEmbedder(DEFAULT_MODEL);
  console.log(`\n모델 로딩 ${((Date.now() - t) / 1000).toFixed(1)}s (${DEFAULT_MODEL})`);
  await run('하이브리드 (의미 60% + 키워드 20% + 메타데이터 20%)', embedder);
}
