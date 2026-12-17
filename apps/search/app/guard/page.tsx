import { Card, PageTitle } from '@/components/ui';

const PROTECTED: { name: string; how: string }[] = [
  { name: '좋아요 / 좋아요 취소', how: '하트 버튼(게시물·릴스·댓글), 사진 더블클릭' },
  { name: '팔로우 / 팔로우 취소', how: '팔로우·맞팔로우 버튼, 팔로우 취소 확인 버튼' },
  { name: 'DM 반응', how: 'DM 하트·반응 버튼, 메시지 더블클릭' },
  { name: '메시지 보내기', how: '보내기 버튼, DM·스토리 답장 입력창 Enter (기본 꺼짐)' },
  { name: '댓글 게시', how: '게시 버튼, 댓글 입력창 Enter (기본 꺼짐)' },
  { name: '스토리 열기', how: '스토리 트레이, 스토리 링크, 테두리 있는 프로필 사진, 다음 스토리(버튼·→ 키)' },
  { name: '하이라이트 열기', how: '하이라이트 표지·링크 — 게시 시각을 알 수 없다고 안내' },
];

export default function GuardPage() {
  return (
    <div className="space-y-4">
      <PageTitle
        title="보호 설정 (Recall Guard)"
        sub="Instagram Web에서 의도하지 않은 좋아요·팔로우·DM 반응·스토리 열람을 누르기 전에 막거나 한 번 더 확인하는 Chrome 확장 프로그램이에요."
      />

      <Card>
        <h2 className="mb-2 font-semibold">어떻게 동작하나요</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            Instagram 페이지가 버튼 입력을 받기 <b>전에</b> 가로채요. 이미 보낸 동작을 나중에 취소하는 방식이 아니에요.
          </li>
          <li>
            <b>확인 모드</b>: “이 계정을 팔로우하려고 해요. 상대가 알림을 받을 수 있어요.”처럼 묻고, <i>이번 한 번 허용</i>을 누르면 그 동작만 한 번
            실행해요.
          </li>
          <li>
            <b>엄격 모드</b>: 설정을 바꾸기 전까지 막아요.
          </li>
          <li>더블클릭·단축키처럼 똑같이 다시 실행할 수 없는 입력은 막기만 하고, 진행하려면 보호를 10분간 멈추도록 안내해요.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">보호하는 동작</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">동작</th>
                <th className="py-1 pr-3 font-medium">가로채는 입력</th>
                <th className="py-1 font-medium">상태</th>
              </tr>
            </thead>
            <tbody>
              {PROTECTED.map((p) => (
                <tr key={p.name} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">{p.name}</td>
                  <td className="py-2 pr-3 text-muted">{p.how}</td>
                  <td className="py-2 whitespace-nowrap text-amber-700 dark:text-amber-400">실제 사이트 검증 전</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          모든 규칙은 합성 테스트 페이지에서 단위 테스트와 실제 Chromium 브라우저 테스트를 통과했어요. 하지만 실제 Instagram 화면에서 확인하기 전에는 확장 팝업에도
          “보호 동작 중 · 실제 사이트 검증 전”으로만 표시해요(제안서 4.7.1). Instagram 화면 구조가 다르거나 바뀌면 놓칠 수 있어요.
        </p>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">설치해 보기 (개발자 모드)</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>
            저장소 루트에서 <code>npm run build:guard</code>
          </li>
          <li>
            Chrome 주소창에 <code>chrome://extensions</code> → 오른쪽 위 <i>개발자 모드</i> 켜기
          </li>
          <li>
            <i>압축해제된 확장 프로그램 로드</i> → <code>apps/guard/dist</code> 폴더 선택
          </li>
          <li>Instagram Web을 새로고침하고, 툴바의 Recall Guard 아이콘에서 보호 수준과 동작을 고르세요.</li>
        </ol>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">휴대폰에서</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <b className="text-ink">Android</b>: Firefox for Android에 설치해요(<code>apps/guard/dist-firefox</code>). 지금은 개발용 임시 설치예요.
          </li>
          <li>
            <b className="text-ink">iPhone·iPad</b>: Safari 웹 확장으로 감싸야 해서 Mac의 Xcode가 필요해요(<code>apps/guard/dist-safari</code>). 아직 실제 iPhone에서
            확인하지 않았어요.
          </li>
          <li>탭은 막고 안내 창을 띄우되, 버튼 위에서 시작한 스크롤은 막지 않아요. 사진·DM 메시지를 두 번 탭해 누르는 좋아요·반응도 두 번째 탭에서 막아요.</li>
          <li>Instagram 앱은 막을 수 없어요. 휴대폰 웹 브라우저로 instagram.com을 볼 때만 보호돼요.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">하지 못하는 것</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>익명 열람을 보장하지 않아요. 이미 열린 스토리·DM의 열람 기록이나 읽음 표시는 숨기지 못해요.</li>
          <li>하이라이트 속 스토리의 게시 시각은 공식적으로 알 수 없어서, 항상 “알 수 없음”으로 보고 경고해요. 안전하다고 표시하지 않아요.</li>
          <li>Instagram 모바일 앱, 지원하지 않는 브라우저, 주소창에 직접 입력한 스토리 주소, 스토리 자동 넘김은 막지 못해요.</li>
          <li>비밀번호를 받지 않고, Instagram 서버에 요청을 보내거나 데이터를 수집하지 않아요. 설정은 이 브라우저(chrome.storage.local)에만 저장돼요.</li>
        </ul>
      </Card>
    </div>
  );
}
