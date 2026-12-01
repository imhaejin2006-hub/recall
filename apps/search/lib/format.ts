import type { Platform } from '@recall/core';

export const PLATFORM_LABEL: Record<Platform | 'mixed', string> = {
  kakaotalk: '카카오톡',
  instagram: 'Instagram',
  telegram: 'Telegram',
  slack: 'Slack',
  mixed: '여러 플랫폼',
};

export function fmtDateTime(ts: number): string {
  return new Date(ts).toLocaleString('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** 원문을 바꾸지 않고, 일치하는 단어에만 <mark> 를 씌우기 위한 분할 */
export function splitByTerms(text: string, terms: string[]): { t: string; hit: boolean }[] {
  const clean = [...new Set(terms.filter((t) => t.length >= 2))].sort((a, b) => b.length - a.length);
  if (!clean.length) return [{ t: text, hit: false }];
  const re = new RegExp(`(${clean.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text
    .split(re)
    .filter(Boolean)
    .map((t) => ({ t, hit: clean.some((c) => c.toLowerCase() === t.toLowerCase()) }));
}
