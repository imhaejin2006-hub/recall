/** 텍스트 정규화·토큰화·해시 유틸 */

export function nfc(s: string): string {
  return s.normalize('NFC');
}

/**
 * Instagram JSON 내보내기는 UTF-8 바이트를 Latin-1 문자로 이스케이프하는 알려진 문제가 있다
 * (예: "ì\u0095\u0088ë\u0085\u0095" → "안녕"). 그런 문자열만 되돌린다.
 */
export function fixMojibake(s: string): string {
  if (!/[\u0080-ÿ]/.test(s)) return s;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 0xff) return s;
  try {
    const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

const HANGUL_SYLLABLE = /[가-힣]/;
const ONLY_JAMO = /^[ㄱ-ㆎ]+$/;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'at', 'is', 'are', 'was', 'were',
  'it', 'that', 'this', 'we', 'i', 'you', 'my', 'me', 'for', 'with', 'about', 'where', 'when',
  'find', 'show', 'conversation', 'messages', 'message',
]);

/** 공백·구두점 단위 단어 (설명용 원형 유지) */
export function words(text: string): string[] {
  return nfc(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0 && !ONLY_JAMO.test(w));
}

/**
 * BM25용 토큰화. 한국어는 조사·어미가 붙어 형태가 바뀌므로 음절 유니그램 + 바이그램을 쓴다
 * ("숙소비" ↔ "숙소" 가 "숙소" 바이그램으로 연결됨). 라틴 문자는 단어 단위.
 */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const w of words(text)) {
    if (HANGUL_SYLLABLE.test(w)) {
      const chars = [...w];
      for (let i = 0; i < chars.length; i++) {
        out.push(chars[i]!);
        if (i + 1 < chars.length) out.push(chars[i]! + chars[i + 1]!);
      }
    } else if (!STOPWORDS.has(w) && w.length > 1) {
      out.push(w);
    }
  }
  return out;
}

/** cyrb53 — 빠른 비암호 해시 (중복 탐지·결정적 ID용) */
export function hash(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function id(prefix: string, ...parts: (string | number)[]): string {
  return `${prefix}_${hash(parts.join('␟'))}`;
}
