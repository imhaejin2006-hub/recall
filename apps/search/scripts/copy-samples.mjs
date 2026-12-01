// 저장소 루트의 합성 데이터(fixtures/synthetic)를 public/samples 로 복사해
// 웹앱의 "샘플 데이터 불러오기" 버튼에서 쓸 수 있게 한다.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../../fixtures/synthetic/', import.meta.url));
const dst = fileURLToPath(new URL('../public/samples/', import.meta.url));
const files = [
  'kakaotalk_pc_minji.txt',
  'kakaotalk_mobile_team.txt',
  'instagram/inbox/jiho_1029384756/message_1.json',
  'instagram/inbox/seoyeon_5647382910/message_1.html',
  'telegram/result.json',
];
mkdirSync(dst, { recursive: true });
for (const f of files) cpSync(src + f, dst + f, { recursive: true });
writeFileSync(dst + 'manifest.json', JSON.stringify(files, null, 2));
console.log(`copied ${files.length} synthetic samples → public/samples`);
