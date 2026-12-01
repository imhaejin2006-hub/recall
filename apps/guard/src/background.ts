/** 서비스 워커: 안내 창의 "보호 설정" 버튼으로 설정 페이지를 연다 (콘텐츠 스크립트는 직접 열 수 없음) */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'recall-guard:open-settings') void chrome.runtime.openOptionsPage();
  return false;
});
