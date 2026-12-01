// 합성 Instagram DM JSON 생성기.
// 실제 Instagram 내보내기처럼 UTF-8 바이트를 Latin-1 문자로 이스케이프(모지바케)해서 저장한다.
// 사용법: node scripts/make-instagram-fixtures.mjs
import { writeFileSync } from 'node:fs';

const mojibake = (s) => String.fromCharCode(...new TextEncoder().encode(s));
const ts = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const me = '도윤';
const other = '지호';

const msgs = [
  [ts(2023, 3, 11, 23, 40), other, '오늘 영화 재밌었다 ㅎㅎ'],
  [ts(2023, 3, 11, 23, 41), me, '응 다음엔 내가 표 살게'],
  [ts(2023, 3, 11, 23, 42), other, null, { photos: [{ uri: 'messages/inbox/jiho_1029384756/photos/1.jpg' }] }],
  [ts(2023, 5, 2, 1, 5), other, '우리 요즘 연락도 자주 안 하고 만나면 계속 싸우는 것 같아'],
  [ts(2023, 5, 2, 1, 7), me, '나도 그렇게 느꼈어'],
  [ts(2023, 5, 2, 1, 9), other, '서로 지쳐 있는 것 같아. 우리 이제 그만하는 게 맞는 것 같아'],
  [ts(2023, 5, 2, 1, 12), me, '조금만 생각할 시간 줄 수 있어?'],
  [ts(2023, 5, 2, 1, 15), other, '응. 그래도 그동안 고마웠어'],
  [ts(2023, 5, 2, 1, 16), me, 'Liked a message'],
  [ts(2023, 6, 18, 14, 2), other, '혹시 내 충전기 너한테 있어?'],
  [ts(2023, 6, 18, 14, 30), me, '응 경비실에 맡겨둘게'],
  [ts(2023, 6, 18, 14, 31), other, null, { share: { link: 'https://example.com/lost-and-found', share_text: '분실물 보관 안내' } }],
];

const thread = {
  participants: [{ name: mojibake(other) }, { name: mojibake(me) }],
  // Instagram 내보내기는 최신 메시지가 먼저 온다
  messages: msgs
    .slice()
    .reverse()
    .map(([t, sender, content, extra]) => ({
      sender_name: mojibake(sender),
      timestamp_ms: t,
      ...(content ? { content: mojibake(content) } : {}),
      ...(extra ?? {}),
      is_geoblocked_for_viewer: false,
    })),
  title: mojibake(other),
  is_still_participant: true,
  thread_path: 'inbox/jiho_1029384756',
  magic_words: [],
};

writeFileSync(
  new URL('../fixtures/synthetic/instagram/inbox/jiho_1029384756/message_1.json', import.meta.url),
  JSON.stringify(thread, null, 2) + '\n',
);
console.log('wrote instagram json fixture');
