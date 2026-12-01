// 합성 Telegram Desktop 내보내기(result.json) 생성기 — 실제 형식(서식 조각 배열, 서비스 메시지, date_unixtime)을 흉내 낸다.
// 사용법: node scripts/make-telegram-fixtures.mjs
import { writeFileSync } from 'node:fs';

const t = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi);
const iso = (dt) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}T${p(dt.getHours())}:${p(dt.getMinutes())}:00`;
};
const users = { 하린: 'user1001', 도윤: 'user1002', 태오: 'user1003' };
let id = 300;
const msg = (dt, from, text, extra = {}) => ({
  id: ++id,
  type: 'message',
  date: iso(dt),
  date_unixtime: String(Math.floor(dt.getTime() / 1000)),
  from,
  from_id: users[from],
  text,
  text_entities: [],
  ...extra,
});

const messages = [
  { id: ++id, type: 'service', date: iso(t(2024, 9, 1, 20, 0)), date_unixtime: String(Math.floor(t(2024, 9, 1, 20, 0) / 1000)), actor: '하린', actor_id: 'user1001', action: 'create_group', title: '사진동아리 운영진', text: '' },
  msg(t(2024, 9, 1, 20, 1), '하린', '이번 학기 MT 장소 후보 정리해봤어'),
  msg(t(2024, 9, 1, 20, 2), '하린', ['1안 가평 펜션 ', { type: 'bold', text: '1인 6만원' }, ', 2안 춘천 캠핑장 1인 3만5천원']),
  msg(t(2024, 9, 1, 20, 4), '태오', '신입생 많이 오려면 회비 부담 적은 게 낫지 않을까'),
  msg(t(2024, 9, 1, 20, 5), '도윤', '근데 캠핑장은 비 오면 답이 없어'),
  msg(t(2024, 9, 1, 20, 7), '하린', '그럼 투표 올릴게. 금요일까지 정하자'),
  msg(t(2024, 9, 6, 18, 30), '하린', '투표 결과 가평 펜션으로 확정! 예약금 20만원은 내가 먼저 냈어'),
  msg(t(2024, 9, 6, 18, 31), '태오', '고생했어 회비 걷히면 바로 돌려줄게'),
  msg(t(2024, 10, 14, 22, 10), '도윤', null, { photo: 'photos/photo_1@14-10-2024_22-10-00.jpg', text: '' }),
  msg(t(2024, 10, 14, 22, 11), '도윤', '정기 출사 사진 공유 앨범에 올렸어요'),
  msg(t(2024, 10, 14, 22, 15), '태오', ['링크: ', { type: 'link', text: 'https://example.com/album' }]),
  msg(t(2024, 11, 2, 9, 0), '태오', '다음 주 전시회 포스터 인쇄소 마감이 수요일이래'),
  msg(t(2024, 11, 2, 9, 3), '하린', '포스터 시안은 내가 화요일 밤까지 보낼게'),
];

const chat = { name: '사진동아리 운영진', type: 'private_supergroup', id: 1987654321, messages };
writeFileSync(new URL('../fixtures/synthetic/telegram/result.json', import.meta.url), JSON.stringify(chat, null, 1) + '\n');
console.log('wrote telegram fixture');
