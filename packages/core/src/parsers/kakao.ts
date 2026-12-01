import type { MessageType, ParsedConversation, ParsedMessage } from '../types';
import { nfc } from '../text';

/**
 * KakaoTalk "대화 내보내기" TXT 파서.
 * 지원 형식:
 *  - PC:      "--------------- 2024년 7월 2일 화요일 ---------------" + "[민지] [오후 9:12] 내용"
 *  - Android: "2024년 7월 2일 오후 9:12, 민지 : 내용"
 *  - iOS:     "2024. 7. 2. 오후 9:12, 민지 : 내용"
 * 패턴에 맞지 않는 줄은 직전 메시지의 줄바꿈 연속으로 취급한다.
 */

const TITLE = /^(.+?)\s*님과 카카오톡 대화$/;
const SAVED = /^저장한 날짜\s*:/;
const PC_DIVIDER = /^-+\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*\S*\s*-+$/;
const PC_MSG = /^\[(.+?)\] \[(오전|오후) (\d{1,2}):(\d{2})\] ?(.*)$/;
const MOBILE_DATE_HEADER = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*[가-힣]요일$/;
const MOBILE_PREFIX =
  /^(\d{4})(?:년|\.)\s*(\d{1,2})(?:월|\.)\s*(\d{1,2})(?:일|\.)\s*(오전|오후)\s*(\d{1,2}):(\d{2}),?\s*(.*)$/;

export function looksLikeKakao(text: string): boolean {
  const head = text.slice(0, 4000);
  return (
    /카카오톡 대화/.test(head) ||
    head.split(/\r?\n/).some((l) => PC_MSG.test(l) || (MOBILE_PREFIX.test(l) && / : /.test(l)))
  );
}

function to24h(ampm: string, h: number): number {
  if (ampm === '오전') return h === 12 ? 0 : h;
  return h === 12 ? 12 : h + 12;
}

function classify(text: string): MessageType {
  const t = text.trim();
  if (/^사진( \d+장)?$/.test(t)) return 'photo';
  if (t === '동영상') return 'video';
  if (t === '음성메시지') return 'audio';
  if (/^파일:/.test(t)) return 'file';
  if (t === '삭제된 메시지입니다.') return 'system';
  if (/^https?:\/\/\S+$/.test(t)) return 'link';
  return 'text';
}

export function parseKakaoTxt(raw: string, sourceFile: string): ParsedConversation {
  const lines = nfc(raw.replace(/^﻿/, '')).split(/\r?\n/);
  let title = sourceFile.replace(/\.[^.]+$/, '');
  let day: { y: number; m: number; d: number } | null = null;
  const messages: ParsedMessage[] = [];
  let last: ParsedMessage | null = null;
  let titleFound = false;

  const push = (m: ParsedMessage) => {
    messages.push(m);
    last = m;
  };

  for (const line of lines) {
    if (!titleFound) {
      const t = TITLE.exec(line.trim());
      if (t) {
        title = t[1]!;
        titleFound = true;
        continue;
      }
    }
    if (SAVED.test(line)) continue;

    let mt = PC_DIVIDER.exec(line.trim());
    if (mt) {
      day = { y: +mt[1]!, m: +mt[2]!, d: +mt[3]! };
      last = null;
      continue;
    }
    mt = MOBILE_DATE_HEADER.exec(line.trim());
    if (mt) {
      day = { y: +mt[1]!, m: +mt[2]!, d: +mt[3]! };
      last = null;
      continue;
    }
    mt = PC_MSG.exec(line);
    if (mt && day) {
      const sentAt = new Date(day.y, day.m - 1, day.d, to24h(mt[2]!, +mt[3]!), +mt[4]!).getTime();
      push({ sender: mt[1]!.trim(), sentAt, text: mt[5]!, type: 'text' });
      continue;
    }
    mt = MOBILE_PREFIX.exec(line);
    if (mt) {
      const rest = mt[7]!;
      const sep = rest.indexOf(' : ');
      if (sep < 0) {
        // "민지님이 들어왔습니다." 같은 시스템 줄
        last = null;
        continue;
      }
      const sentAt = new Date(+mt[1]!, +mt[2]! - 1, +mt[3]!, to24h(mt[4]!, +mt[5]!), +mt[6]!).getTime();
      push({ sender: rest.slice(0, sep).trim(), sentAt, text: rest.slice(sep + 3), type: 'text' });
      continue;
    }
    if (last) (last as ParsedMessage).text += '\n' + line;
  }

  for (const m of messages) {
    m.text = m.text.replace(/\s+$/, '');
    m.type = classify(m.text);
  }
  const participants = [...new Set(messages.map((m) => m.sender))];
  // 내보내기는 이미 시간순이지만, 안정 정렬로 보장한다.
  messages.sort((a, b) => a.sentAt - b.sentAt);
  return { platform: 'kakaotalk', title, participants, messages, sourceFile };
}
