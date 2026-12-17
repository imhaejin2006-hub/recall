// 합성 "Instagram 비슷한" 페이지의 사이트 쪽 동작 흉내.
// 실제 Instagram(React)처럼 document 에서 이벤트를 위임 처리하고, 일어난 동작을 window.__actions 에 기록한다.
// Recall Guard 규칙은 data-site-action 속성을 보지 않는다 — 접근성 이름·링크 경로만 본다.
export function installSite(doc, win) {
  win.__actions = [];
  const record = (a) => win.__actions.push(a);
  doc.addEventListener('click', (e) => {
    const el = e.target.closest('[data-site-action]');
    if (!el) return;
    if (el.tagName === 'A') e.preventDefault(); // SPA 라우팅 흉내
    record(el.dataset.siteAction);
  });
  doc.addEventListener('dblclick', (e) => {
    const el = e.target.closest('[data-site-dblclick]');
    if (el) record(el.dataset.siteDblclick);
  });
  // 휴대폰 웹: 사이트가 터치 두 번(두 번째 touchend)을 직접 세어 "두 번 탭 좋아요"를 만든다
  let lastTap = { at: 0, el: null };
  doc.addEventListener('touchend', (e) => {
    const el = e.target.closest('[data-site-dblclick]');
    if (!el) return;
    const now = Date.now();
    if (lastTap.el === el && now - lastTap.at < 300) {
      record(`${el.dataset.siteDblclick}:tap`);
      lastTap = { at: 0, el: null };
    } else lastTap = { at: now, el };
  });
  doc.addEventListener('keydown', (e) => {
    const box = e.target.closest('[data-site-enter]');
    if (box && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      record(box.dataset.siteEnter);
      return;
    }
    const btn = e.target.closest('[role="button"][data-site-action]');
    if (btn && (e.key === 'Enter' || e.key === ' ')) record(btn.dataset.siteAction);
    if (e.key === 'ArrowRight' && doc.body.dataset.page === 'story') record('next-story-key');
  });
  doc.addEventListener('submit', (e) => {
    e.preventDefault();
    record(e.target.dataset.siteSubmit ?? 'submit');
  });
}
