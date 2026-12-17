import { Card, PageTitle } from '@/components/ui';

const PROTECTED: { name: string; when: string }[] = [
  { name: '좋아요', when: '하트 버튼을 누르거나 사진을 두 번 누를 때' },
  { name: '팔로우 / 팔로우 취소', when: '팔로우·맞팔로우 버튼을 누를 때' },
  { name: 'DM 반응', when: '메시지에 하트·반응을 남길 때' },
  { name: '메시지 보내기', when: 'DM·스토리 답장을 보낼 때 (원할 때만 켜기)' },
  { name: '댓글 달기', when: '댓글을 게시할 때 (원할 때만 켜기)' },
  { name: '스토리 열기', when: '스토리를 열면 상대에게 본 기록이 남을 때' },
  { name: '하이라이트 열기', when: '하이라이트를 열 때' },
];

export default function GuardPage() {
  return (
    <div className="space-y-4">
      <PageTitle
        title="Recall Guard"
        sub="Instagram에서 실수로 좋아요·팔로우를 누르거나 스토리를 열기 전에 한 번 더 물어봐 주는 Chrome 확장 프로그램이에요."
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <a
          href="https://www.instagram.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          Instagram 열기 ↗
        </a>
        <span className="text-xs text-muted">새 탭에서 열려요. Recall Guard가 설치된 Chrome에서 보호돼요.</span>
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">이렇게 도와줘요</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            누르는 <b>순간</b> 먼저 멈춰요. 상대에게 알림이 가기 전이에요.
          </li>
          <li>
            <b>확인 모드</b>: “이 계정을 팔로우하려고 해요. 상대가 알림을 받을 수 있어요.”처럼 물어봐요. <i>이번 한 번 허용</i>을 누르면 그대로
            진행돼요.
          </li>
          <li>
            <b>엄격 모드</b>: 묻지 않고 막아요. 필요할 때 보호를 10분간 멈출 수 있어요.
          </li>
          <li>툴바의 Recall Guard 아이콘을 눌러 모드와 막을 동작을 고를 수 있어요.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">막아 주는 동작</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <tbody>
              {PROTECTED.map((p) => (
                <tr key={p.name} className="border-t border-line align-top first:border-t-0">
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">{p.name}</td>
                  <td className="py-2 text-muted">{p.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">알아 두세요</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>컴퓨터의 Chrome에서 instagram.com을 볼 때 동작해요. 휴대폰 Instagram 앱에서는 막지 못해요.</li>
          <li>이미 연 스토리나 읽은 DM의 기록은 지울 수 없어요. 익명으로 볼 수 있게 해 주는 기능은 아니에요.</li>
          <li>하이라이트는 언제 올라온 스토리인지 알 수 없어서, 열기 전에 항상 한 번 물어봐요.</li>
          <li>Instagram 화면이 바뀌면 일부 버튼을 놓칠 수 있어요. 중요한 순간에는 한 번 더 확인해 주세요.</li>
          <li>비밀번호를 묻지 않고, 내 활동을 어디로도 보내지 않아요. 설정은 이 브라우저에만 저장돼요.</li>
        </ul>
      </Card>
    </div>
  );
}
