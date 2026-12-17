import type { NextConfig } from 'next';

// GitHub Pages처럼 하위 경로(/recall)에 올릴 때만 NEXT_PUBLIC_BASE_PATH=/recall 로 빌드한다.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  transpilePackages: ['@recall/core'],
  // 모든 처리는 브라우저에서 일어난다. 서버 런타임에 대화 데이터를 보내는 API 경로는 없다.
  output: 'export',
  // 정적 호스팅(GitHub Pages 등)에서 /search → /search/index.html 로 열리게
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
};

export default nextConfig;
