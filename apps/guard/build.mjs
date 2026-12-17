// 확장 프로그램 번들: src/*.ts → <출력>/*.js, public/* → <출력>/
//
//   dist/          Chrome·Edge (데스크톱)                          — chrome://extensions 에서 로드
//   dist-firefox/  Firefox 데스크톱 + Firefox for Android (휴대폰)  — web-ext run / about:debugging
//   dist-safari/   Safari macOS + iPhone·iPad                      — Xcode의 safari-web-extension-converter 입력
//
// 세 빌드는 같은 소스를 쓴다. 다른 점은 manifest(백그라운드 방식, Firefox ID)와
// API 네임스페이스뿐이다(Firefox·Safari는 Promise를 돌려주는 `browser.*`를 쓴다).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const base = JSON.parse(readFileSync('public/manifest.json', 'utf8'));

const TARGETS = {
  chrome: { out: 'dist', define: {}, manifest: (m) => m },
  firefox: {
    out: 'dist-firefox',
    define: { chrome: 'browser' },
    manifest: ({ minimum_chrome_version, ...m }) => ({
      ...m,
      // Firefox MV3는 서비스 워커 대신 이벤트 페이지(background.scripts)를 쓴다
      background: { scripts: ['background.js'] },
      browser_specific_settings: {
        gecko: {
          id: 'recall-guard@recall-project',
          strict_min_version: '128.0',
          // 이 확장은 어떤 데이터도 수집·전송하지 않는다 (AMO 데이터 수집 신고)
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: { strict_min_version: '128.0' },
      },
    }),
  },
  safari: {
    out: 'dist-safari',
    define: { chrome: 'browser' },
    manifest: ({ minimum_chrome_version, ...m }) => m,
  },
};

const only = process.argv[2];
for (const [name, t] of Object.entries(TARGETS)) {
  if (only && only !== name) continue;
  rmSync(t.out, { recursive: true, force: true });
  mkdirSync(t.out, { recursive: true });
  await build({
    entryPoints: { content: 'src/content.ts', popup: 'src/popup.ts', background: 'src/background.ts' },
    bundle: true,
    format: 'iife',
    target: name === 'chrome' ? 'chrome120' : ['firefox128', 'safari16'],
    define: t.define,
    outdir: t.out,
    logLevel: 'warning',
  });
  cpSync('public', t.out, { recursive: true });
  writeFileSync(`${t.out}/manifest.json`, JSON.stringify(t.manifest(structuredClone(base)), null, 2) + '\n');
  console.log(`Recall Guard (${name}) → apps/guard/${t.out}`);
}
