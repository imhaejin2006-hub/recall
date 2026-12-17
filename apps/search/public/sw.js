/*
 * Recall 서비스 워커 — 앱 화면(정적 파일)만 캐시해서 오프라인에서도 열리게 한다.
 * 대화 데이터는 IndexedDB에 있고 여기서 다루지 않는다. 외부로 보내는 요청도 없다.
 *
 * 공유 대상(share target, Android Chrome): 카카오톡 "대화 내보내기" → 공유 → Recall 을 고르면
 * 파일이 POST ./share-target/ 으로 들어온다. 파일을 이 기기의 Cache Storage에 잠깐 넣고
 * 데이터 관리 화면(?shared=1)으로 보내면, 화면이 꺼내서 가져온 뒤 바로 지운다.
 */
const VERSION = 'recall-v1';
const SHARE_CACHE = 'recall-share';
const SCOPE = self.registration.scope; // 예: https://example.github.io/recall/
const PAGES = ['', 'search/', 'conversations/', 'conversations/view/', 'bookmarks/', 'data/', 'guard/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(PAGES.map((p) => SCOPE + p)))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('recall-v') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function receiveShare(request) {
  const form = await request.formData();
  const files = form.getAll('files').filter((f) => typeof f !== 'string');
  const cache = await caches.open(SHARE_CACHE);
  for (const old of await cache.keys()) await cache.delete(old);
  const names = [];
  for (const [i, f] of files.entries()) {
    const key = `${SCOPE}__shared/${i}`;
    names.push({ key, name: f.name || `shared-${i}.txt` });
    await cache.put(key, new Response(f));
  }
  await cache.put(`${SCOPE}__shared/index.json`, new Response(JSON.stringify(names), { headers: { 'content-type': 'application/json' } }));
  return Response.redirect(`${SCOPE}data/?shared=1`, 303);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (!url.href.startsWith(SCOPE)) return; // 모델 파일(Hugging Face) 등 다른 주소는 브라우저·Transformers.js 캐시에 맡긴다

  if (req.method === 'POST' && url.pathname.replace(/\/?$/, '/').endsWith('/share-target/')) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    // 화면: 네트워크 우선, 오프라인이면 캐시
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, copy));
          return res;
        })
        .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? (await caches.match(SCOPE)) ?? Response.error()),
    );
    return;
  }

  // 정적 파일(_next/static 은 파일 이름에 해시가 있어 바뀌지 않음): 캐시 우선
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ??
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.includes('/_next/') || url.pathname.includes('/icons/'))) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
