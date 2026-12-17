# Recall

> **Explore Freely. Interact Intentionally.**
> 기억나는 대로 과거 대화를 찾고, 의도하지 않은 소셜 상호작용 없이 정보를 탐색하는 도구

Recall은 'Data & AI' 수업 프로젝트로 만드는 제품으로, 두 모듈로 이뤄져 있어요.

| 모듈 | 무엇을 하나 | 상태 |
| --- | --- | --- |
| **Recall Search** (`apps/search`) | 카카오톡·인스타그램에서 **직접 내보낸** 대화 파일을 브라우저 안에서 읽어, 정확한 단어 대신 *상황 설명*으로 검색하고 읽기 전용으로 다시 보는 웹앱 | ✅ Phase 1 구현 |
| **Recall 봇** (`apps/telegram-bot`) | Telegram 공식 Bot API로 받은 그룹 대화(관리자 동의 후)와 Telegram Desktop 내보내기를 내 컴퓨터에 암호화 저장하고, Telegram 개인 채팅에서 문장으로 검색 | 🧪 Phase 2 개념 증명 |
| **Recall Guard** (`apps/guard`) | Instagram Web에서 좋아요·팔로우·DM 반응·스토리·하이라이트 열기를 누르기 **전에** 막거나 한 번 더 확인하는 Chrome(MV3) 확장 | ✅ Phase 3 구현 · 실제 Instagram에서 동작 확인(사용자, 2026-12-17) · 휴대폰 웹(Firefox Android, Safari iOS) 빌드 |

## 휴대폰에서

- **웹앱**: 휴대폰 브라우저에서 열고 홈 화면에 추가(PWA)할 수 있어요. GitHub Pages에 정적 사이트로 배포해요(`.github/workflows/pages.yml`). 대화는 여전히 그 휴대폰 안에만 저장돼요.
- **Guard**: Firefox for Android(`apps/guard/dist-firefox`)와 iPhone Safari(`apps/guard/dist-safari`, Xcode 필요)용으로도 빌드해요. 탭·두 번 탭 좋아요를 막고, 스크롤은 막지 않아요. Instagram 앱 자체는 막을 수 없어요.
- **Telegram 봇**: 휴대폰 Telegram 앱에서 검색해요. 컴퓨터를 꺼도 쓰려면 서버에서 실행해요(`deploy/telegram-bot/`).

자세한 방법과 검증 기록: [docs/mobile.md](docs/mobile.md)

## 원칙

- **로컬 우선** — 대화 파일은 브라우저 안에서만 파싱·저장(IndexedDB)·검색해요. 서버나 외부 AI로 보내지 않아요.
- **비밀번호 수집 금지, 비공식 API·스크래핑 금지** — 사용자가 플랫폼의 공식 "내보내기" 기능으로 받은 파일만 읽어요.
- **원문 우선** — 자동 생성 설명은 원문과 시각적으로 구분하고, 원문에 없는 내용을 만들어내지 않아요.
- **거짓 안심 금지** — Guard는 검증되지 않은 동작을 "보호 중"으로 표시하지 않아요.
- **합성 데이터로 개발** — 저장소에는 실제 개인 대화를 넣지 않아요 (`fixtures/synthetic`).

## 빠른 시작

Node.js 20 이상이 필요해요.

```bash
npm install
```

```bash
npm run dev
```

브라우저에서 <http://localhost:3000> → **데이터 관리 → 합성 샘플 데이터 불러오기** → **대화 검색**에서
"여행 계획하면서 숙박비 때문에 의견이 갈렸던 대화"처럼 검색해 보세요.
처음 한 번은 다국어 임베딩 모델(약 120MB)을 내려받아 브라우저에 캐시해요. 모델이 준비되기 전이나 의미 검색을 끄면 키워드 검색으로 동작해요.

```bash
npm test          # 단위·통합 테스트 (core 31개, guard 32개, telegram-bot 17개)
npm run test:guard:e2e   # 확장을 실제 Chromium에 설치해 합성 Instagram 페이지로 브라우저 테스트 (Playwright)
npm run eval      # 합성 데이터로 검색 품질 평가 (실제 모델 사용)
npm run build     # 웹앱 정적 빌드 + 확장 프로그램 빌드
npm run bot       # Telegram 봇 실행 (설정: apps/telegram-bot/README.md)
```

Guard 확장 설치: `npm run build:guard` → `chrome://extensions` → 개발자 모드 → **압축해제된 확장 프로그램 로드** → `apps/guard/dist`. 휴대폰은 [docs/mobile.md](docs/mobile.md).

## 저장소 구조 (npm workspaces 모노레포)

```
recall/
├─ packages/core/        # @recall/core — 플랫폼 독립 로직 (웹앱·평가 스크립트·향후 Slack 커넥터가 공유)
│  ├─ src/parsers/       #   KakaoTalk TXT(PC·Android·iOS), Instagram JSON·HTML, Telegram Desktop JSON, ZIP 라우팅
│  ├─ src/normalize.ts   #   내부 스키마(제안서 6장) 정규화, 결정적 ID, 중복 제거·병합
│  ├─ src/segment.ts     #   맥락 세그먼트(시간 간격·길이 기준)
│  ├─ src/bm25.ts        #   BM25 (한국어 음절 바이그램 토큰화)
│  ├─ src/embedding.ts   #   Transformers.js 다국어 임베더 (multilingual-e5-small)
│  ├─ src/search.ts      #   하이브리드 랭킹 60/20/20, 자동 설명, 관련 메시지 하이라이트
│  ├─ src/store.ts       #   IndexedDB / 메모리 저장소
│  ├─ src/service.ts     #   가져오기 상태 머신 → 색인 → 검색 → 삭제
│  └─ test/
├─ apps/search/          # @recall/search — Next.js + TypeScript + Tailwind (정적 export)
│  ├─ app/               #   홈 · 대화 검색 · 대화 목록/읽기 전용 뷰어 · 북마크 · 데이터 관리 · 보호 설정
│  └─ lib/embed.worker.ts#   Web Worker에서 임베딩 (UI 멈춤 방지)
├─ apps/telegram-bot/    # @recall/telegram-bot — 공식 Bot API 봇 (long polling, 암호화 파일 저장소)
│  ├─ src/api.ts         #   Bot API 클라이언트 (429·5xx 재시도, 401·409 중단)
│  ├─ src/bot.ts         #   동의 기반 그룹 기록, 운영자 전용 검색, 내보내기 가져오기
│  └─ src/secureStore.ts #   AES-256-GCM 암호화 저장소
├─ apps/guard/           # @recall/guard — Chrome MV3 확장 (esbuild)
│  ├─ src/interceptor.ts #   캡처 단계 가로채기, 확인/엄격 모드, 한 번 허용, 컨트롤 스캔
│  ├─ src/rules.ts       #   Instagram 규칙 13개 (접근성 이름·링크 경로 기반, 규칙별 실제 검증일)
│  ├─ src/dialog.ts      #   안내 창 (Shadow DOM)
│  ├─ src/state.ts       #   보호 상태 머신 (제안서 7.4)
│  ├─ src/settings.ts    #   보호 설정 저장/검증 (chrome.storage.local)
│  ├─ src/status.ts      #   "켜짐" vs "검증됨" 상태 계산
│  ├─ src/content.ts, popup.ts, background.ts
│  └─ e2e/run.mjs        #   Playwright 브라우저 회귀 테스트
├─ fixtures/synthetic/   # 합성 대화 데이터 + 평가 질의 + 합성 Instagram Web 페이지(instagram-web/)
├─ scripts/              # 평가 스크립트, 합성 데이터 생성기
└─ docs/                 # 평가 결과 등
```

`apps/guard`는 `@recall/core`에 의존하지 않아서, 나중에 별도 저장소로 떼어내기 쉬워요.

## Phase 1 — Recall Search에서 구현한 것

**데이터 흐름** (제안서 5.2): 내보낸 파일 → 검증 → 파싱 → 정규화 → 맥락 세그먼트 → 임베딩 → 로컬 색인 → 자연어 질의 → 하이브리드 랭킹 → 읽기 전용 결과

- **가져오기**: KakaoTalk TXT(PC/Android/iOS 형식, 여러 줄 메시지, 시스템 줄 제외), Instagram JSON(UTF-8 모지바케 복원), Instagram HTML(정적 파싱 — `<script>` 실행·추출 안 함), ZIP(대화 파일만 골라 읽음). 상태 머신 `EMPTY → VALIDATING → PARSING → INDEXING → READY / ERROR`(7.2)와 진행 상황 표시.
- **정규화·중복 제거**: (대화, 보낸 사람, 시각, 내용) 해시 + 등장 순서로 결정적 ID를 만들어, 같은 아카이브를 다시 올려도 중복이 생기지 않고 같은 분에 보낸 "ㅋㅋ" 두 개는 둘 다 보존해요. 더 최신 아카이브는 기존 기록에 병합돼요(10.4, 10.7). 다른 플랫폼의 같은 이름을 같은 사람으로 가정하지 않아요(4.5).
- **하이브리드 검색**(4.3, 5.4): 의미 유사도 60%(브라우저 안 `multilingual-e5-small`) + BM25 키워드 20% + 메타데이터 20%(질문 속 참여자 이름, "2024년 7월" 같은 날짜). 플랫폼·참여자·대화방·기간 필터.
- **맥락 재구성**(4.4): 결과마다 원문 메시지, 참여자, 시각, 플랫폼, 관련 메시지 하이라이트, 점수, 관련성 수준("부분적으로만 관련" 등), **자동 생성 설명**(점선 박스로 원문과 구분), 이전/이후 맥락 펼치기.
- **읽기 전용 뷰어**(4.6): 입력창·반응·팔로우·통화 버튼이 없음. 대화 내 검색과 이전/다음 이동, 메시지 북마크, 날짜 구분선.
- **데이터 관리**(8.10): 아카이브·대화·전체 영구 삭제(색인·임베딩·북마크까지 함께 삭제), 저장 용량·색인 상태, 의미 검색 켜기/끄기.

## 검색 품질 (합성 데이터)

`npm run eval` 결과 — 질의 18개(한국어 14, 영어 4), 상위 5개 안에 정답 메시지가 있는 비율(제안서 14.1):

| 방식 | Top-1 | Top-5 |
| --- | --- | --- |
| 키워드 전용 (BM25 + 메타데이터) | 44% | 61% |
| 하이브리드 (의미 + 키워드 + 메타데이터) | 72% | **100%** |

> 직접 만든 소규모 합성 데이터(대화 5개)라서 실제 성능을 보장하지 않아요. 자세한 내용은 [docs/eval-results.md](docs/eval-results.md).

## 로드맵 (제안서 13.1)

- [x] **Phase 1 — Recall Search**: 파일 가져오기, 정규화, 로컬 하이브리드 검색, 맥락 재구성, 읽기 전용 뷰어
  - [ ] 남은 일: 검색 기록(선택 저장), 북마크 폴더 관리, 참여자 별칭 연결 UI, AI 재랭킹, 대용량 아카이브 성능 측정
- [ ] **Phase 2 — 공식 API 개념 증명**
  - [x] Telegram Bot API 봇: 관리자 opt-in 그룹 기록, 수정 메시지 반영, Desktop 내보내기 병합, 운영자 전용 검색, 암호화 저장, 오류 처리 — 가짜 API 자동 검증 완료, 실제 봇 검증은 [체크리스트](docs/phase2-telegram-validation.md)
  - [ ] 실제 Telegram 봇·테스트 그룹으로 체크리스트 수행
  - [ ] Slack 테스트 워크스페이스, 최소 권한 OAuth, `conversations.history`/`replies` 조회, 같은 스키마로 정규화, 요청 범위 처리. API 데이터 처리 권한이 제한되면 AI 검색은 합성 데이터로만 검증. API 영구 색인은 기본 꺼짐.
- [ ] **Phase 3 — Recall Guard**
  - [x] 좋아요·팔로우·DM 반응·보내기·댓글 가로채기, 엄격·확인 모드(한 번만 허용), 스토리·하이라이트 열기 전 경고, 보호 상태 표시, 자동 브라우저 회귀 테스트 — [검증 기록](docs/phase3-guard-validation.md)
  - [ ] 실제 Instagram Web에서 규칙별 검증 (체크리스트) → 통과한 규칙만 "검증됨"으로 표시
- [ ] **Phase 4 — 실험적 검증**: 공식 하이라이트 메타데이터 가용성, 다른 브라우저·모바일 웹 가능성, 다른 메신저 연동(최신 약관 확인 후)

## 한계 (정직하게)

- 내보내기 파일에 없는 메시지(삭제된 메시지, 사라지는 메시지 등)는 찾을 수 없어요. 실시간 동기화가 아니에요.
- 카카오톡 PC 내보내기는 분 단위 시각만 있어서 같은 분의 메시지는 파일 순서를 따라요.
- 내보내기 파일만으로는 누가 "나"인지 알 수 없어서 뷰어는 말풍선 좌우 대신 참여자별 색으로 구분해요.
- Guard 규칙은 합성 페이지·브라우저 테스트와 사용자의 실제 Instagram 사용(2026-12-17)으로 확인했어요. 항목별 기록은 아직 없고, Instagram 화면 구조가 바뀌면 놓칠 수 있어요. 익명 열람이나 모든 활동 기록 차단을 보장하지 않아요.
- 자동 생성 설명은 규칙 기반(의미 유사도 수준, 겹치는 단어, 참여자·날짜 일치)이며 LLM을 쓰지 않아요.

## 기술 스택

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · IndexedDB(`idb`) · Transformers.js(`@huggingface/transformers`, ONNX Runtime Web) · `node-html-parser` · `fflate` · Vitest · happy-dom · Playwright · esbuild · Chrome Extension Manifest V3
