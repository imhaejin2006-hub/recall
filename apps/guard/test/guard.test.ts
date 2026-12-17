import { describe, expect, it } from 'vitest';
import { ProtectionStateMachine } from '../src/state';
import { DEFAULT_PREFERENCE, sanitizePreference } from '../src/settings';
import { computeStatus } from '../src/status';
import type { InteractionRule } from '../src/rules';

const ig = new URL('https://www.instagram.com/some.profile/');

describe('보호 상태 머신 (7.4)', () => {
  it('허용된 전이만 가능', () => {
    const m = new ProtectionStateMachine();
    expect(() => m.to('ACTION_BLOCKED')).toThrow();
    m.to('PROTECTED');
    m.to('AWAITING_CONFIRMATION');
    m.to('TEMPORARILY_ALLOWED');
    expect(m.can('AWAITING_CONFIRMATION')).toBe(false);
    m.to('PROTECTED');
    m.to('UNSUPPORTED');
    expect(m.can('DISABLED')).toBe(false);
  });
});

describe('설정 검증', () => {
  it('손상된 값은 기본값으로, 알 수 없는 동작은 제거', () => {
    const p = sanitizePreference({ protectionMode: 'yolo', blockedActionTypes: ['like', 'hack'], protectionEnabled: 'yes' });
    expect(p.protectionMode).toBe('confirm');
    expect(p.blockedActionTypes).toEqual(['like']);
    expect(p.protectionEnabled).toBe(true);
    expect(sanitizePreference(undefined)).toEqual(DEFAULT_PREFERENCE);
  });
});

describe('보호 상태 표시 — 켜짐과 검증됨을 구분 (4.7.1)', () => {
  it('규칙이 없으면 보호 중이라고 표시하지 않는다', () => {
    const s = computeStatus(DEFAULT_PREFERENCE, ig, []);
    expect(s.kind).toBe('enabled_unverified');
    expect(s.protectedActions).toEqual([]);
  });
  it('검증 전 규칙도 내부 kind 로만 구분하고, 사용자 문구에는 검증 단계를 드러내지 않는다', () => {
    const s = computeStatus(DEFAULT_PREFERENCE, ig);
    expect(s.kind).toBe('active_unverified');
    expect(s.label).toBe('보호 중');
    expect(s.label + s.detail).not.toMatch(/검증|합성|규칙/);
    expect(s.protectedActions).toEqual(expect.arrayContaining(['like', 'follow', 'story_open', 'highlight_open']));
    expect(s.verifiedActions).toEqual([]);
  });
  it('꺼짐 / 일시 중지 / 지원 안 되는 사이트', () => {
    expect(computeStatus({ ...DEFAULT_PREFERENCE, protectionEnabled: false }, ig).kind).toBe('off');
    expect(computeStatus({ ...DEFAULT_PREFERENCE, suspendedUntil: 2_000 }, ig, undefined, 1_000).kind).toBe('suspended');
    expect(computeStatus(DEFAULT_PREFERENCE, new URL('https://example.com')).kind).toBe('unsupported');
  });
  it('일부 동작만 검증된 경우 partially_verified', () => {
    const likeRule: InteractionRule = {
      id: 'like-v1',
      action: 'like',
      paths: [/^\//],
      detect: () => null,
      confidence: 'label',
      verifiedOn: '2026-01-01',
      description: 'test',
    };
    const s = computeStatus(DEFAULT_PREFERENCE, ig, [likeRule]);
    expect(s.kind).toBe('partially_verified');
    expect(s.protectedActions).toEqual(['like']);
    expect(s.unprotectedActions).toContain('follow');
  });
});
