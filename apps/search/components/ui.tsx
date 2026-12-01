import type { ReactNode } from 'react';
import type { Platform } from '@recall/core';
import { PLATFORM_LABEL } from '@/lib/format';

export function PlatformBadge({ platform }: { platform: Platform | 'mixed' }) {
  const dot = platform === 'kakaotalk' ? 'bg-kakao' : platform === 'instagram' ? 'bg-insta' : platform === 'telegram' ? 'bg-sky-500' : 'bg-muted';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs text-muted">
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
      {PLATFORM_LABEL[platform]}
    </span>
  );
}

export function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      읽기 전용
    </span>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-card p-5 ${className}`}>{children}</section>;
}

export function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </header>
  );
}

export function Button({
  children,
  variant = 'default',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'ghost' }) {
  const styles = {
    default: 'border border-line bg-card hover:bg-paper',
    primary: 'bg-accent text-white hover:opacity-90',
    danger: 'border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-950',
    ghost: 'text-muted hover:text-ink',
  }[variant];
  return (
    <button
      {...rest}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-40 ${styles} ${rest.className ?? ''}`}
    >
      {children}
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">{children}</p>;
}
