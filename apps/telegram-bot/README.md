# Recall Telegram 봇 (Phase 2 개념 증명)

Telegram 안에서 **기억나는 대로 대화를 찾는** 봇이에요. 공식 [Bot API](https://core.telegram.org/bots/api)만 쓰고, 데이터는 봇을 실행하는 **내 컴퓨터에만 암호화해** 저장해요.

```
그룹 ──(관리자 /record on 이후 새 메시지)──▶ 봇 ──▶ 내 컴퓨터: 정규화 → 세그먼트 → (선택) 로컬 임베딩 → 암호화 저장
Telegram Desktop 내보내기 result.json ──(운영자가 개인 채팅으로 전송)──▶ 봇 ──▶ 같은 저장소에 병합
운영자 ──(개인 채팅: "예약금 돌려주기로 한 대화")──▶ 봇 ──▶ 하이브리드 검색 결과 + 자동 설명 + /context_N
```

## 무엇이 되고, 무엇이 안 되나

| | |
| --- | --- |
| ✅ | 그룹에서 관리자가 켠 **이후의** 새 메시지 기록·검색 (수정된 메시지 반영) |
| ✅ | Telegram Desktop 공식 내보내기(`result.json`, 20MB 이하)로 과거 대화 가져오기 — 봇 기록과 같은 대화로 합쳐짐 |
| ✅ | 운영자 개인 채팅에서 문장 검색, 앞뒤 대화 보기, 대화별·전체 삭제 |
| ❌ | 봇이 들어가기 **전** 메시지 — Bot API가 주지 않아요 |
| ❌ | 내 개인 1:1 대화 자동 수집 — 봇은 자기에게 온 메시지만 받아요. 개인 대화는 Desktop 내보내기로 가져오세요 |
| ❌ | 삭제된 메시지 반영 — Bot API가 삭제 알림을 주지 않아요 |
| ❌ | 다른 봇의 메시지 — Telegram이 봇끼리는 보여주지 않아요 |

## 설정 (10분)

1. **봇 만들기** — Telegram 앱에서 [@BotFather](https://t.me/BotFather) → `/newbot` → 이름·아이디 입력 → **토큰**을 받아요. 토큰은 비밀번호처럼 다뤄 주세요(채팅·깃허브에 올리지 않기).
2. **그룹 기록을 쓰려면** — BotFather → `/mybots` → 내 봇 → *Bot Settings* → *Group Privacy* → **Turn off**. (켜져 있으면 봇은 명령과 자기에게 온 답장만 받아요.) 또는 그룹에서 봇을 관리자로 지정해도 돼요.
3. **개인정보 처리방침** — BotFather → *Edit Bot* → *Edit Privacy Policy* 에 아래 [개인정보 안내](#개인정보-안내)를 넣거나 링크를 등록해요 (Bot Developer Terms 4).
4. **환경 설정** — `apps/telegram-bot/.env.example` 을 `apps/telegram-bot/.env` 로 복사하고 채워요.
   - `TELEGRAM_BOT_TOKEN` — 1번 토큰
   - `RECALL_DATA_KEY` — 저장소 암호화 패스프레이즈(12자 이상). 잃어버리면 기록을 열 수 없어요
   - `RECALL_OWNER_ID` — 처음엔 비워 두고 실행 → 봇에게 `/whoami` → 나온 숫자를 넣고 다시 실행
   - `RECALL_SEMANTIC` — `on` 이면 이 컴퓨터에서 다국어 임베딩 모델로 의미 검색(처음 약 120MB 다운로드). 기본 `off`(키워드 검색)
5. **실행** — 저장소 루트에서

   ```bash
   npm run bot
   ```

   `Ctrl+C` 로 멈추면 저장하고 종료해요. 봇은 컴퓨터가 켜져 있고 이 명령이 실행 중일 때만 응답해요.

## 항상 켜 두기 — 휴대폰에서 언제든 검색

검색은 원래 휴대폰 Telegram 앱에서 돼요. 다만 **봇 프로그램이 어딘가에서 실행 중일 때만** 답해요. 컴퓨터를 꺼도 쓰려면 아래 중 하나를 고르세요.
**같은 봇은 한 곳에서만** 실행해야 해요. 두 곳에서 켜면 Telegram이 거절해요(409).

| 방법 | 비용 | 데이터가 있는 곳 | 알아 둘 점 |
| --- | --- | --- | --- |
| A. 집 컴퓨터를 켜 둔 채 실행 | 무료 | 내 컴퓨터 | `caffeinate -is npm run bot` (Mac 잠자기 방지). 컴퓨터를 끄면 멈춰요 |
| B. 서버에서 Docker로 실행 | 서버 요금(무료 등급이 있는 곳도 있음) | 서버의 영구 볼륨 | 아래 명령. 컴퓨터를 꺼도 돼요 |
| C. Linux 서버에서 systemd로 실행 | 서버 요금 | 서버 디스크 | `deploy/telegram-bot/recall-telegram-bot.service` |

**B. Docker** — 저장소 루트에서 실행해요.

```bash
docker build -f deploy/telegram-bot/Dockerfile -t recall-telegram-bot .
```

```bash
docker run -d --restart unless-stopped --env-file apps/telegram-bot/.env -v recall-data:/data --name recall-bot recall-telegram-bot
```

- 토큰과 암호화 키는 이미지에 넣지 않아요. 실행할 때 `--env-file`로만 줘요(`.dockerignore`가 `.env`·`.data`를 막아요).
- 암호화 저장소와 의미 검색 모델 캐시는 볼륨 `/data`에 남아서, 재시작해도 그대로예요.
- 로그: `docker logs -f recall-bot`. 멈추기: `docker stop recall-bot`(저장하고 종료).
- 지금 내 컴퓨터에 있는 기록을 옮기려면 `apps/telegram-bot/.data/recall-telegram.enc`를 볼륨의 `/data/`로 복사해요. 같은 `RECALL_DATA_KEY`가 필요해요.

**서버에 둘 때 달라지는 점 (정직하게)**
- 대화 기록이 **내 기기가 아니라 서버**에 저장돼요. 파일은 AES-256-GCM으로 암호화돼 있어요.
- 다만 봇이 실행 중에 기록을 읽으려면 키도 같은 서버의 환경변수에 있어야 해요. 그래서 암호화가 막는 것은 **디스크·백업이 유출되는 경우**예요. 서버 관리자나 서버를 장악한 사람까지 막지는 못해요.
- 신뢰할 수 있는 서버만 쓰고, 그룹 공지(`/privacy`)에도 "운영자 서버에 저장"이라고 알려 주세요.
- 의미 검색(`RECALL_SEMANTIC=on`)은 메모리를 약 500MB 더 써요. 작은 서버라면 `off`로 시작하세요.

## 명령

| 어디서 | 명령 | 설명 |
| --- | --- | --- |
| 개인 채팅(운영자) | 그냥 문장 / `/search 문장` | 검색 (상위 3개 + 자동 생성 설명) |
| | `/context_1` | 1번 결과의 앞뒤 대화 |
| | 파일 보내기 `result.json` | Telegram Desktop 내보내기 가져오기 |
| | `/status` · `/chats` · `/forget_chat_N` · `/forget_all 확인` | 상태 · 목록 · 대화 삭제 · 전체 삭제 |
| 개인 채팅(누구나) | `/whoami` · `/privacy` | 내 ID · 개인정보 안내 |
| 그룹 | `/record on` · `/record off` (관리자) | 이 그룹 기록 켜기/끄기 — 켜면 그룹 전체에 공지 |
| | `/forget` (관리자) | 이 그룹의 저장된 기록 삭제 + 기록 끄기 |
| | `/privacy` | 개인정보 안내 |

그룹에서 `/search` 를 해도 결과는 보여주지 않아요. 다른 멤버의 대화가 그룹에 다시 노출되지 않도록요.

## 개인정보 안내

- **저장 위치**: 봇 운영자 컴퓨터의 암호화(AES-256-GCM) 파일 한 개(`apps/telegram-bot/.data/`). 외부 서버나 외부 AI 서비스로 보내지 않아요. 의미 검색 모델도 이 컴퓨터에서 실행돼요.
- **저장 항목**: 대화방 이름, 보낸 사람 표시 이름, 메시지 텍스트·사진 설명, 보낸 시각, 메시지 번호. Telegram 사용자 ID, 사진·파일, 다른 봇의 메시지는 저장하지 않아요.
- **동의**: 그룹 기록은 기본 꺼짐. 관리자가 켜면 그룹에 공지하고, 그 뒤 메시지만 저장해요.
- **목적 제한**: 운영자 개인의 대화 검색만. 데이터셋 구축, AI 모델 학습, 제3자 제공을 하지 않아요.
- **삭제**: 관리자 `/forget`(그룹 단위), 운영자 `/forget_chat_N`·`/forget_all 확인`. 개별 요청은 운영자에게.

## 약관 검토 메모 (2026-12-02 확인)

[Telegram Bot Platform Developer Terms](https://telegram.org/tos/bot-developers)에서 이 설계에 영향을 준 조항이에요. 법률 자문이 아니며, 배포 전에 다시 확인해야 해요.

- **4 / 4.2** — 처리방침 공개, 요청 시 지체 없이 삭제, 필요 없어지면 삭제 → `/privacy`, `/forget*`
- **4.3** — 서비스에 꼭 필요한 것 이상 수집 금지, *대규모 데이터셋·ML 모델·AI 제품을 위한 수집*은 항상 금지 → 저장 항목 최소화, 학습 없음, 개인 검색 목적만. 다만 "AI 제품"의 범위가 모호해서 **실제 Telegram 데이터에 대한 의미(임베딩) 색인은 기본 꺼짐**으로 두고, 의미 검색 품질은 합성 데이터로 검증했어요(제안서 4.2.1 원칙).
- **4.4** — 저장 데이터 암호화, 유출 시 사용자 알림 → 암호화 파일 저장소
- **4.5** — API 자격 증명 비공개 → `.env`(git 제외), 오류·로그에 토큰을 남기지 않음
- 그룹 메시지 기록 자체를 명시적으로 금지하는 조항은 없지만, 4.3의 동의 조항은 "사용자가 직접 제출한" 데이터를 기준으로 해요. 그래서 관리자 opt-in과 그룹 공지를 필수로 했어요.

## 테스트

```bash
npm test -w @recall/telegram-bot
```

실제 네트워크 대신 공식 Bot API 응답 형식을 흉내 낸 가짜 서버(`test/fakeTelegram.ts`)로 확인해요. 동의 흐름, 운영자 전용 검색, 수정 메시지, 내보내기 병합, 429·5xx 재시도, 401·409 중단, 4096자 분할, 암호화 저장소를 검증해요. 실제 봇으로 해 볼 항목은 [docs/phase2-telegram-validation.md](../../docs/phase2-telegram-validation.md)에 있어요.
