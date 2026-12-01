import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@recall/core'],
  // 모든 처리는 브라우저에서 일어난다. 서버 런타임에 대화 데이터를 보내는 API 경로는 없다.
  output: 'export',
  images: { unoptimized: true },
};

export default nextConfig;
