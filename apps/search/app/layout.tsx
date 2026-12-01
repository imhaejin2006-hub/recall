import type { Metadata } from 'next';
import './globals.css';
import { Nav } from '@/components/Nav';

export const metadata: Metadata = {
  title: 'Recall — 기억나는 대로 찾는 대화 검색',
  description: '가져온 대화 기록을 기기 안에서 맥락으로 검색하고, 읽기 전용으로 다시 보는 도구',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen font-sans antialiased">
        <Nav />
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-5xl px-4 pb-10 text-xs text-muted">
          Explore Freely. Interact Intentionally. · 모든 대화 데이터는 이 브라우저(IndexedDB)에만 저장되고 처리됩니다.
        </footer>
      </body>
    </html>
  );
}
