/**
 * 실행:  npm run bot   (저장소 루트)
 * 설정은 apps/telegram-bot/.env 또는 환경변수 — .env.example 참고. 토큰을 코드나 저장소에 넣지 마세요.
 */
import { fileURLToPath } from 'node:url';
import { RecallService, createTransformersEmbedder, DEFAULT_MODEL, type Embedder } from '@recall/core';
import { TelegramApi, TelegramError } from './api';
import { RecallTelegramBot } from './bot';
import { EncryptedFileStore } from './secureStore';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
try {
  process.loadEnvFile(envPath);
} catch {
  /* .env 없이 환경변수만 써도 된다 */
}

function fail(msg: string): never {
  console.error(`✘ ${msg}`);
  process.exit(1);
}

const env = (k: string) => process.env[k]?.trim() || undefined;
const token = env('TELEGRAM_BOT_TOKEN') ?? fail('TELEGRAM_BOT_TOKEN 이 없어요. @BotFather 에서 봇을 만들고 apps/telegram-bot/.env 에 넣어 주세요.');
const dataKey = env('RECALL_DATA_KEY') ?? fail('RECALL_DATA_KEY(저장소 암호화 패스프레이즈, 12자 이상)가 없어요.');
const ownerRaw = env('RECALL_OWNER_ID');
const ownerId = ownerRaw ? Number(ownerRaw) : null;
if (ownerRaw && !Number.isSafeInteger(ownerId)) fail('RECALL_OWNER_ID 는 숫자여야 해요. 봇에게 /whoami 를 보내 확인하세요.');
const dataFile = process.env.RECALL_DATA_FILE ?? fileURLToPath(new URL('../.data/recall-telegram.enc', import.meta.url));

let store: EncryptedFileStore;
let api: TelegramApi;
try {
  store = EncryptedFileStore.open(dataFile, dataKey);
  api = new TelegramApi({ token });
} catch (e) {
  fail((e as Error).message);
}
const service = new RecallService(store);
let embedder: Embedder | null = null;
if (process.env.RECALL_SEMANTIC === 'on') {
  console.log(`의미 검색 모델 로딩 중 (${DEFAULT_MODEL}, 이 컴퓨터에서 실행)…`);
  embedder = await createTransformersEmbedder(DEFAULT_MODEL, { cacheDir: env('RECALL_MODEL_CACHE') });
  const n = await service.indexPending(embedder);
  if (n) console.log(`기존 세그먼트 ${n}개 의미 색인 완료`);
}

const bot = new RecallTelegramBot({ api, service, store, ownerId, embedder, log: (...a) => console.warn(...a), info: (l) => console.log(`${new Date().toLocaleTimeString('ko-KR')} ${l}`) });

const controller = new AbortController();
const stop = async () => {
  controller.abort();
  await store.flush();
  console.log('\n저장하고 종료했어요.');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

try {
  const me = await bot.init();
  console.log(`✔ @${me.username} 실행 중 (long polling). 검색: ${embedder ? '의미+키워드' : '키워드'} · 운영자: ${ownerId ?? '미설정 — 봇에게 /whoami'}`);
  console.log(`  데이터: ${dataFile} (암호화)`);
  await bot.run(controller.signal);
} catch (e) {
  await store.flush();
  if (e instanceof TelegramError && (e.code === 401 || e.code === 404)) fail('토큰이 잘못됐거나 폐기됐어요. @BotFather 에서 확인하세요.');
  if (e instanceof TelegramError && e.code === 409) fail('같은 봇이 다른 곳에서 실행 중이에요(getUpdates 충돌). 다른 실행을 멈춰 주세요.');
  throw e;
}
