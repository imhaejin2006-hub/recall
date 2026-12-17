import { unzipSync } from 'fflate';
import type { ParsedConversation } from '../types';
import { looksLikeKakao, looksLikeKakaoCsv, parseKakaoCsv, parseKakaoTxt } from './kakao';
import { looksLikeTelegramExport, parseTelegramExport } from './telegram';
import {
  looksLikeInstagramHtml,
  looksLikeInstagramJson,
  parseInstagramHtml,
  parseInstagramJson,
} from './instagram';

export { parseKakaoTxt, parseKakaoCsv } from './kakao';
export { parseInstagramJson, parseInstagramHtml, parseIgDate } from './instagram';
export { parseTelegramExport, telegramText, telegramChatKey } from './telegram';

export interface ImportFile {
  name: string;
  data: Uint8Array | string;
}

export interface ParseOutcome {
  conversations: ParsedConversation[];
  /** 지원하지 않거나 해석하지 못한 파일 (오류가 아니라 보고용) */
  skipped: { name: string; reason: string }[];
}

export const MAX_FILE_BYTES = 100 * 1024 * 1024;

const decoder = new TextDecoder('utf-8');
const asText = (d: Uint8Array | string) => (typeof d === 'string' ? d : decoder.decode(d));
const sizeOf = (d: Uint8Array | string) => (typeof d === 'string' ? d.length * 2 : d.byteLength);

/** 파일 하나(또는 ZIP)를 검증하고 알맞은 파서로 보낸다 (7.1 단계 4~5). */
export function parseFiles(files: ImportFile[]): ParseOutcome {
  const out: ParseOutcome = { conversations: [], skipped: [] };
  for (const f of files) parseOne(f, out, 0);
  return out;
}

function parseOne(f: ImportFile, out: ParseOutcome, depth: number): void {
  const lower = f.name.toLowerCase();
  if (sizeOf(f.data) > MAX_FILE_BYTES) {
    out.skipped.push({ name: f.name, reason: '파일이 너무 큽니다(100MB 초과).' });
    return;
  }
  try {
    if (lower.endsWith('.zip')) {
      if (depth > 0 || typeof f.data === 'string') {
        out.skipped.push({ name: f.name, reason: '중첩 ZIP은 지원하지 않습니다.' });
        return;
      }
      const entries = unzipSync(f.data, {
        filter: (e) => !e.name.startsWith('__MACOSX/') && /\.(txt|csv|json|html?)$/i.test(e.name),
      });
      const names = Object.keys(entries).filter((n) => isCandidateInZip(n));
      if (names.length === 0) out.skipped.push({ name: f.name, reason: 'ZIP 안에 지원하는 대화 파일이 없습니다.' });
      for (const n of names) parseOne({ name: n, data: entries[n]! }, out, depth + 1);
      return;
    }
    const text = asText(f.data);
    if (lower.endsWith('.csv')) {
      if (!looksLikeKakaoCsv(text)) {
        out.skipped.push({ name: f.name, reason: 'KakaoTalk CSV 형식(Date,User,Message)을 찾지 못했습니다.' });
        return;
      }
      pushIfAny(parseKakaoCsv(text, f.name), out);
      return;
    }
    if (lower.endsWith('.txt')) {
      if (!looksLikeKakao(text)) {
        out.skipped.push({ name: f.name, reason: 'KakaoTalk 대화 형식을 찾지 못했습니다.' });
        return;
      }
      pushIfAny(parseKakaoTxt(text, f.name), out);
      return;
    }
    if (lower.endsWith('.json')) {
      const obj = JSON.parse(text) as unknown;
      if (looksLikeTelegramExport(obj)) {
        for (const c of parseTelegramExport(obj, f.name)) pushIfAny(c, out);
        return;
      }
      if (!looksLikeInstagramJson(obj)) {
        out.skipped.push({ name: f.name, reason: 'Instagram 또는 Telegram 대화 JSON이 아닙니다.' });
        return;
      }
      pushIfAny(parseInstagramJson(text, f.name), out);
      return;
    }
    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      if (!looksLikeInstagramHtml(text)) {
        out.skipped.push({ name: f.name, reason: 'Instagram 메시지 HTML이 아닙니다.' });
        return;
      }
      pushIfAny(parseInstagramHtml(text, f.name), out);
      return;
    }
    out.skipped.push({ name: f.name, reason: '지원하지 않는 파일 형식입니다 (TXT/CSV/JSON/HTML/ZIP).' });
  } catch (e) {
    out.skipped.push({ name: f.name, reason: `해석 실패: ${(e as Error).message}` });
  }
}

/** Instagram 전체 아카이브 ZIP에는 메시지 외 파일이 많다 — 대화 파일만 고른다. */
function isCandidateInZip(name: string): boolean {
  const base = name.split('/').pop() ?? name;
  if (/\.(txt|csv)$/i.test(base)) return true;
  if (/^message_\d+\.(json|html?)$/i.test(base)) return true;
  if (/^result\.json$/i.test(base)) return true; // Telegram Desktop 내보내기
  return false;
}

function pushIfAny(c: ParsedConversation, out: ParseOutcome) {
  if (c.messages.length === 0) out.skipped.push({ name: c.sourceFile, reason: '메시지가 없습니다.' });
  else out.conversations.push(c);
}
