import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Nav } from '@/components/Nav';
import { PwaRegister } from '@/components/PwaRegister';
import { IndexKeeper } from '@/components/IndexKeeper';
import { InboxImporter } from '@/components/InboxImporter';
import { asset } from '@/lib/base';

export const metadata: Metadata = {
  title: 'Recall — 기억나는 대로 찾는 대화 검색',
  description: '가져온 대화 기록을 기기 안에서 맥락으로 검색하고, 읽기 전용으로 다시 보는 도구',
  manifest: asset('/manifest.webmanifest'),
  icons: { icon: asset('/icons/icon-192.png'), apple: asset('/icons/apple-touch-icon.png') },
  appleWebApp: { capable: true, title: 'Recall', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f6f2' },
    { media: '(prefers-color-scheme: dark)', color: '#141416' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen font-sans antialiased">
        <PwaRegister />
        <IndexKeeper />
        <Nav />
        <InboxImporter />
        <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">{children}</main>
        <footer className="mx-auto max-w-5xl px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-xs text-muted">
          Explore Freely. Interact Intentionally. · 모든 대화 데이터는 이 브라우저(IndexedDB)에만 저장되고 처리됩니다.
        </footer>
      </body>
    </html>
  );
}
