// 브라우저 회귀 테스트 (9.6): 빌드된 확장을 Playwright Chromium에 실제로 설치하고,
// https://www.instagram.com/* 요청을 전부 합성 페이지(fixtures/synthetic/instagram-web)로 바꿔치기해서 검증한다.
// 실제 Instagram 서버에는 요청을 보내지 않는다 — 그 밖의 모든 외부 요청은 차단한다.
//
// 실행: npm run test:e2e -w @recall/guard   (먼저 npm run build -w @recall/guard)
import { chromium } from 'playwright';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const FIX = fileURLToPath(new URL('../../../fixtures/synthetic/instagram-web/', import.meta.url));
if (!existsSync(join(DIST, 'manifest.json'))) throw new Error('먼저 npm run build -w @recall/guard 를 실행하세요');

const PAGES = { '/': 'feed.html', '/minji.k/': 'profile.html', '/direct/t/1234/': 'direct.html', '/stories/minji.k/3456/': 'story.html' };

const profile = mkdtempSync(join(tmpdir(), 'recall-guard-e2e-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
});

const blocked = [];
await ctx.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.protocol === 'chrome-extension:') return route.continue();
  if (url.hostname !== 'www.instagram.com') {
    blocked.push(url.href);
    return route.abort();
  }
  if (url.pathname.endsWith('/site.mjs'))
    return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(FIX, 'site.mjs')) });
  const file = PAGES[url.pathname];
  if (!file) return route.fulfill({ status: 404, body: 'not in fixtures' });
  return route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(join(FIX, file)) });
});

let sw = ctx.serviceWorkers()[0];
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const extId = new URL(sw.url()).host;

const results = [];
async function test(name, fn) {
  const page = await ctx.newPage();
  try {
    await fn(page);
    results.push(['✔', name]);
  } catch (e) {
    results.push(['✘', name, e.message.split('\n')[0]]);
  } finally {
    await page.close();
  }
}

const open = async (page, path) => {
  await page.goto(`https://www.instagram.com${path}`);
  await page.waitForFunction(() => Array.isArray(window.__actions));
};
const actions = (page) => page.evaluate(() => window.__actions);
const title = (page) => page.locator('#recall-guard-dialog h2');
const btn = (page, id) => page.locator(`#recall-guard-dialog button[data-id="${id}"]`);
const site = (page, a) => page.locator(`[data-site-action="${a}"]`);

async function setPref(patch) {
  const page = await ctx.newPage();
  await page.goto(`chrome-extension://${extId}/popup.html`);
  await page.evaluate(async (patch) => {
    const key = 'recall.guard.preference';
    const cur = (await chrome.storage.local.get(key))[key] ?? {};
    await chrome.storage.local.set({ [key]: { ...cur, ...patch } });
  }, patch);
  await page.close();
}

await test('확인 모드: 실제 마우스 클릭 좋아요 → 막힘 → 한 번 허용', async (page) => {
  await open(page, '/');
  await site(page, 'like').click();
  await title(page).waitFor();
  assert.equal(await title(page).textContent(), '좋아요 확인');
  assert.deepEqual(await actions(page), []);
  await btn(page, 'allow').click();
  assert.deepEqual(await actions(page), ['like']);
  await site(page, 'like').click();
  await btn(page, 'cancel').click();
  assert.deepEqual(await actions(page), ['like']);
});

await test('키보드: Tab 초점 후 Enter', async (page) => {
  await open(page, '/');
  await site(page, 'like').focus();
  await page.keyboard.press('Enter');
  await title(page).waitFor();
  assert.deepEqual(await actions(page), []);
  await page.keyboard.press('Escape');
  assert.equal(await title(page).count(), 0);
});

await test('사진 더블클릭 좋아요 → 보호 중지만 제안', async (page) => {
  await open(page, '/');
  await page.locator('.media img').dblclick({ force: true });
  await title(page).waitFor();
  assert.equal(await btn(page, 'allow').count(), 0);
  assert.equal(await btn(page, 'suspend').count(), 1);
  await btn(page, 'cancel').click();
  assert.deepEqual(await actions(page), []);
});

await test('보호 대상이 아닌 버튼은 그대로 동작', async (page) => {
  await open(page, '/');
  await site(page, 'save').click();
  await site(page, 'open-comments').click();
  assert.deepEqual(await actions(page), ['save', 'open-comments']);
  assert.equal(await title(page).count(), 0);
});

await test('스토리 링크 → 열람 기록 경고 → 계속 열기', async (page) => {
  await open(page, '/');
  await site(page, 'open-story-link').click();
  await title(page).waitFor();
  assert.equal(await title(page).textContent(), '스토리 열기 확인');
  assert.equal(await btn(page, 'allow').textContent(), '계속 열기');
  await btn(page, 'allow').click();
  assert.deepEqual(await actions(page), ['open-story-link']);
});

await test('하이라이트 → "게시 시각을 확인할 수 없어요" 안내', async (page) => {
  await open(page, '/minji.k/');
  await site(page, 'open-highlight-cover').click();
  await title(page).waitFor();
  assert.equal(await title(page).textContent(), '하이라이트 열람 안내');
  assert.match(await page.locator('#recall-guard-dialog #rg-body').textContent(), /게시 시각을 확인할 수 없어요/);
  await btn(page, 'cancel').click();
  assert.deepEqual(await actions(page), []);
});

await test('DM: 하트 반응 막힘, 답장 버튼 통과', async (page) => {
  await open(page, '/direct/t/1234/');
  await site(page, 'dm-heart').click();
  await title(page).waitFor();
  assert.equal(await title(page).textContent(), 'DM 반응 확인');
  await btn(page, 'cancel').click();
  await site(page, 'dm-reply').click();
  assert.deepEqual(await actions(page), ['dm-reply']);
});

await test('설정 저장소(chrome.storage) → 엄격 모드 즉시 반영', async (page) => {
  await setPref({ protectionMode: 'strict' });
  await open(page, '/minji.k/');
  await site(page, 'follow-profile').click();
  await title(page).waitFor();
  assert.equal(await title(page).textContent(), '팔로우 차단됨');
  assert.equal(await btn(page, 'allow').count(), 0);
  await btn(page, 'cancel').click();
  assert.deepEqual(await actions(page), []);
  await setPref({ protectionMode: 'confirm' });
});

await test('보호 끄기 → 모두 통과', async (page) => {
  await setPref({ protectionEnabled: false });
  await open(page, '/');
  await site(page, 'like').click();
  await site(page, 'follow-feed').click();
  assert.deepEqual(await actions(page), ['like', 'follow-feed']);
  await setPref({ protectionEnabled: true });
});

await test('안내 창의 "보호 설정" → 설정 페이지가 새 탭으로 열림 (서비스 워커)', async (page) => {
  await open(page, '/');
  await site(page, 'like').click();
  const opened = ctx.waitForEvent('page', { timeout: 5000 });
  await btn(page, 'settings').click();
  const settings = await opened;
  await settings.waitForLoadState();
  assert.match(settings.url(), /popup\.html$/);
  await settings.close();
  assert.deepEqual(await actions(page), []);
});

await test('팝업(설정 페이지)이 상태와 검증 여부를 구분해 표시', async (page) => {
  await page.goto(`chrome-extension://${extId}/popup.html`);
  await page.locator('#status-label').filter({ hasNotText: '상태 확인 중' }).waitFor();
  assert.equal(await page.locator('#status-label').textContent(), '보호 동작 중 · 실제 사이트 검증 전');
  assert.match(await page.locator('#status-extra').textContent(), /실제 사이트 검증: 없음/);
});

await ctx.close();
rmSync(profile, { recursive: true, force: true });

// ---- 휴대폰 터치 (Chromium 모바일 에뮬레이션: 실제 터치 이벤트 → 브라우저가 click 합성) ----
const mprofile = mkdtempSync(join(tmpdir(), 'recall-guard-e2e-m-'));
const mctx = await chromium.launchPersistentContext(mprofile, {
  channel: 'chromium',
  headless: true,
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
});
await mctx.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.protocol === 'chrome-extension:') return route.continue();
  if (url.hostname !== 'www.instagram.com') {
    blocked.push(url.href);
    return route.abort();
  }
  if (url.pathname.endsWith('/site.mjs')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(FIX, 'site.mjs')) });
  const file = PAGES[url.pathname];
  return file ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(join(FIX, file)) }) : route.fulfill({ status: 404, body: '' });
});
async function mtest(name, fn) {
  const page = await mctx.newPage();
  try {
    await fn(page);
    results.push(['✔', `[휴대폰] ${name}`]);
  } catch (e) {
    results.push(['✘', `[휴대폰] ${name}`, e.message.split('\n')[0]]);
  } finally {
    await page.close();
  }
}
/** 화면 안에서 실제로 그 요소가 맨 위에 있는 지점 (다른 요소에 가려지거나 화면 밖인 곳을 피함) */
const center = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.scrollIntoView({ block: 'center' });
    // 보이는 부분의 가운데 — 가장자리는 휴대폰 브라우저의 터치 보정이 옆 버튼으로 붙일 수 있다
    const r = el.getBoundingClientRect();
    const x = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2;
    const y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2;
    if (!el.contains(document.elementFromPoint(x, y))) throw new Error(`탭할 수 있는 지점 없음: ${sel}`);
    return { x, y };
  }, selector);

await mtest('하트 탭 → 안내 창 → 한 번 허용', async (page) => {
  await open(page, '/');
  await site(page, 'like').tap();
  await title(page).waitFor();
  assert.deepEqual(await actions(page), []);
  await btn(page, 'allow').tap();
  assert.deepEqual(await actions(page), ['like']);
});

await mtest('사진 두 번 탭 좋아요 → 막고 "보호 중지"만 제안', async (page) => {
  await open(page, '/');
  const p = await center(page, '.media');
  await page.touchscreen.tap(p.x, p.y);
  await page.touchscreen.tap(p.x + 2, p.y + 2);
  await title(page).waitFor();
  assert.equal(await btn(page, 'allow').count(), 0);
  assert.ok(!(await actions(page)).includes('like-dblclick:tap'));
  await btn(page, 'cancel').tap();
});

await mtest('보호 대상 아닌 버튼은 탭이 그대로 동작', async (page) => {
  await open(page, '/');
  await site(page, 'save').tap();
  assert.deepEqual(await actions(page), ['save']);
  assert.equal(await title(page).count(), 0);
});

await mctx.close();
rmSync(mprofile, { recursive: true, force: true });

for (const r of results) console.log(r.join(' '));
const failed = results.filter((r) => r[0] === '✘').length;
console.log(`\n${results.length - failed}/${results.length} 통과 · 외부 요청 차단 ${blocked.length}건`);
process.exit(failed ? 1 : 0);
