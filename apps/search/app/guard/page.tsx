import { Card, PageTitle } from '@/components/ui';

export default function GuardPage() {
  return (
    <div className="space-y-4">
      <PageTitle title="보호 설정 (Recall Guard)" sub="Instagram Web에서 실수로 좋아요·팔로우·스토리 열람을 하지 않도록 돕는 Chrome 확장 프로그램이에요." />
      <Card>
        <p className="text-sm">
          보호 설정은 확장 프로그램 팝업에서 바꿔요. 현재 저장소의 <code>apps/guard</code>는 <b>Phase 3 준비용 뼈대</b>로, 설정 저장·팝업·상태 머신만 들어 있고
          실제 Instagram 버튼 차단 규칙은 아직 없어요.
        </p>
        <p className="mt-2 text-sm text-muted">
          그래서 확장 프로그램은 Instagram에서 “보호 켜짐(검증 안 됨)”으로만 표시하고, 보호되고 있다고 거짓으로 안내하지 않아요(제안서 4.7.1, 7.4).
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
        </ol>
      </Card>
    </div>
  );
}
