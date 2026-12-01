// 확장 프로그램 번들: src/*.ts → dist/*.js, public/* → dist/
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
await build({
  entryPoints: { content: 'src/content.ts', popup: 'src/popup.ts', background: 'src/background.ts' },
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
  logLevel: 'info',
});
cpSync('public', 'dist', { recursive: true });
console.log('Recall Guard → apps/guard/dist (chrome://extensions 에서 "압축해제된 확장 프로그램 로드")');
