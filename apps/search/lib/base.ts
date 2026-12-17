/** 정적 호스팅 하위 경로(예: GitHub Pages의 /recall). 로컬 개발에서는 빈 문자열 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** public/ 아래 파일 주소 — fetch 등 Next가 자동으로 basePath를 붙이지 않는 곳에서 쓴다 */
export const asset = (path: string) => `${BASE_PATH}${path}`;
