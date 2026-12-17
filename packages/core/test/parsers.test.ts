import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { parseFiles, parseIgDate, parseInstagramHtml, parseInstagramJson, parseKakaoCsv, parseKakaoTxt, fixMojibake } from '../src';
import { fixtureFile, readFixture } from './helpers';

describe('KakaoTalk TXT', () => {
  it('PC 형식: 제목·참여자·시간·여러 줄 메시지', () => {
    const c = parseKakaoTxt(readFixture('kakaotalk_pc_minji.txt'), 'pc.txt');
    expect(c.platform).toBe('kakaotalk');
    expect(c.title).toBe('민지');
    expect(c.participants.sort()).toEqual(['도윤', '민지']);
    const first = c.messages[0]!;
    expect(first.sender).toBe('민지');
    expect(new Date(first.sentAt)).toEqual(new Date(2024, 6, 2, 21, 2));
    const last = c.messages[c.messages.length - 1]!;
    expect(last.text).toBe('ㅇㅇ 맞아\n그리고 과제는 다음주 월요일까지야\n늦으면 감점이래');
    expect(c.messages.find((m) => m.text === '사진')?.type).toBe('photo');
    // 오전 12시/오후 12시 변환
    const lunch = c.messages.find((m) => m.text.startsWith('너 오늘 점심'))!;
    expect(new Date(lunch.sentAt).getHours()).toBe(12);
  });

  it('모바일 형식: 시스템 줄 제외, 여러 줄, 같은 분의 반복 메시지 보존', () => {
    const c = parseKakaoTxt(readFixture('kakaotalk_mobile_team.txt'), 'm.txt');
    expect(c.title).toBe('데이터분석 조별과제');
    expect(c.messages.some((m) => m.text.includes('들어왔습니다'))).toBe(false);
    expect(c.messages.filter((m) => m.text === 'ㅋㅋ')).toHaveLength(2);
    const notes = c.messages.find((m) => m.text.startsWith('오늘 회의 정리'))!;
    expect(notes.text.split('\n')).toHaveLength(5);
    expect(c.messages.find((m) => m.text === '사진 3장')?.type).toBe('photo');
    expect(new Date(c.messages.find((m) => m.text.startsWith('미안 나 크롤링'))!.sentAt).getHours()).toBe(1);
  });

  it('iOS 형식도 읽는다', () => {
    const c = parseKakaoTxt('2024. 3. 2. 오후 3:12, 민지 : 안녕\n2024. 3. 2. 오전 12:05, 도윤 : 응', 'ios.txt');
    expect(c.messages.map((m) => [m.sender, new Date(m.sentAt).getHours()])).toEqual([
      ['도윤', 0],
      ['민지', 15],
    ]);
  });
});

describe('Instagram', () => {
  it('JSON: 모지바케 복원, 시간순 정렬, 첨부/공유/시스템 분류', () => {
    const c = parseInstagramJson(readFixture('instagram/inbox/jiho_1029384756/message_1.json'), 'x.json');
    expect(c.title).toBe('지호');
    expect(c.participants).toEqual(['지호', '도윤']);
    expect(c.messages[0]!.text).toBe('오늘 영화 재밌었다 ㅎㅎ');
    for (let i = 1; i < c.messages.length; i++) expect(c.messages[i]!.sentAt).toBeGreaterThanOrEqual(c.messages[i - 1]!.sentAt);
    expect(c.messages.find((m) => m.type === 'photo')?.attachment).toContain('photos/1.jpg');
    expect(c.messages.find((m) => m.type === 'link')?.text).toBe('분실물 보관 안내');
    expect(c.messages.find((m) => m.text === 'Liked a message')?.type).toBe('system');
  });

  it('HTML: 스크립트 무시, 보낸 사람·날짜·사진 추출', () => {
    const c = parseInstagramHtml(readFixture('instagram/inbox/seoyeon_5647382910/message_1.html'), 'x.html');
    expect(c.title).toBe('서연');
    expect(c.participants).toEqual(['서연', '도윤']);
    expect(c.messages).toHaveLength(7);
    expect(c.messages.some((m) => m.text.includes('alert'))).toBe(false);
    expect(c.messages[0]!.text).toContain('통계학 책');
    expect(c.messages.find((m) => m.type === 'photo')?.attachment).toContain('9.jpg');
    expect(c.messages[c.messages.length - 1]!.text).toContain('airport');
  });

  it('날짜 문자열', () => {
    expect(new Date(parseIgDate('Aug 05, 2024 10:41 pm')!)).toEqual(new Date(2024, 7, 5, 22, 41));
    expect(new Date(parseIgDate('Jan 01, 2024, 12:05 AM')!)).toEqual(new Date(2024, 0, 1, 0, 5));
    expect(new Date(parseIgDate('2024년 8월 5일 오후 10:41')!)).toEqual(new Date(2024, 7, 5, 22, 41));
  });

  it('fixMojibake 는 정상 문자열을 바꾸지 않는다', () => {
    expect(fixMojibake('café')).toBe('café');
    expect(fixMojibake('안녕')).toBe('안녕');
  });
});

describe('parseFiles (검증·라우팅)', () => {
  it('ZIP 안의 대화 파일만 골라 읽고 나머지는 건너뛴다', () => {
    const enc = new TextEncoder();
    const zip = zipSync({
      'your_instagram_activity/messages/inbox/jiho_1029384756/message_1.json': fixtureFile(
        'instagram/inbox/jiho_1029384756/message_1.json',
      ).data as Uint8Array,
      'your_instagram_activity/personal_information/personal_information.json': enc.encode('{"x":1}'),
      'Talk_2024.txt': fixtureFile('kakaotalk_pc_minji.txt').data as Uint8Array,
    });
    const out = parseFiles([{ name: 'export.zip', data: zip }]);
    expect(out.conversations.map((c) => c.platform).sort()).toEqual(['instagram', 'kakaotalk']);
  });

  it('지원하지 않는 파일과 잘못된 내용은 이유와 함께 건너뛴다', () => {
    const out = parseFiles([
      { name: 'photo.png', data: new Uint8Array([1, 2, 3]) },
      { name: 'notes.txt', data: '그냥 메모입니다' },
      { name: 'broken.json', data: '{not json' },
    ]);
    expect(out.conversations).toHaveLength(0);
    expect(out.skipped).toHaveLength(3);
  });
});

describe('KakaoTalk CSV (PC·Mac 최신 내보내기)', () => {
  it('Date,User,Message 형식을 따옴표·줄바꿈·쉼표까지 해석한다', () => {
    const c = parseKakaoCsv(readFixture('kakaotalk_pc_minji.csv'), 'KakaoTalk_Chat_민지_2024-12-01-21-03-11.csv');
    expect(c.platform).toBe('kakaotalk');
    expect(c.title).toBe('민지');
    expect(c.participants).toEqual(['민지', '도윤']);
    expect(c.messages).toHaveLength(6);
    expect(c.messages[2]!.text).toBe('잘 곳은 해운대 쪽 에어비앤비 어때? 오션뷰인데, 1박에 18만원');
    expect(c.messages[3]!.text).toBe('헐 18만원은 좀 아니지 않아?\n광안리 쪽도 찾아볼게');
    expect(c.messages[4]!.text).toBe('"오션뷰"는 포기 못 해 ㅋㅋ');
    expect(c.messages[5]!.type).toBe('photo');
    expect(new Date(c.messages[0]!.sentAt).getHours()).toBe(21);
  });

  it('헤더 없는 CSV와 오전/오후 표기도 받는다', () => {
    const c = parseKakaoCsv('2024. 3. 2. 오후 3:12,"민지","안녕"\r\n2024. 3. 2. 오전 12:05,"도윤","응"\r\n', 'chat.csv');
    expect(c.messages.map((m) => [m.sender, new Date(m.sentAt).getHours()])).toEqual([
      ['도윤', 0],
      ['민지', 15],
    ]);
  });

  it('parseFiles가 .csv를 카카오톡으로 보내고, 다른 CSV는 건너뛴다', () => {
    const out = parseFiles([
      { name: 'KakaoTalk_Chat_민지.csv', data: readFixture('kakaotalk_pc_minji.csv') },
      { name: 'grades.csv', data: 'name,score\n민지,90\n' },
    ]);
    expect(out.conversations).toHaveLength(1);
    expect(out.conversations[0]!.messages).toHaveLength(6);
    expect(out.skipped.map((s) => s.name)).toEqual(['grades.csv']);
  });
});
