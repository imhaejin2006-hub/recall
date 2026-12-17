# 휴대폰에서 Recall 쓰기

| 모듈 | 휴대폰에서 | 방법 |
| --- | --- | --- |
| Recall Search (웹앱) | ✅ iPhone·Android 브라우저, 홈 화면 앱(PWA) | GitHub Pages에 올린 주소로 열기 |
| Recall Guard | ✅ Android: Firefox for Android · 🧪 iPhone·iPad: Safari 웹 확장(Xcode 필요) | 아래 2번 |
| Telegram 봇 | ✅ Telegram 앱에서 바로 검색 (봇이 어딘가에서 실행 중일 때) | 아래 3번 |

Instagram **앱** 자체는 어떤 확장도 막을 수 없어요. Guard는 휴대폰 **웹 브라우저**로 instagram.com을 볼 때만 보호해요.

## 1. Recall Search — 휴대폰 브라우저·홈 화면 앱

웹앱은 서버 없이 **휴대폰 브라우저 안에서만** 동작해요. 대화 파일은 그 휴대폰의 IndexedDB에만 저장돼요. 그래서 GitHub Pages 같은 정적 호스팅에 올려도 대화가 서버로 가지 않아요.

**올리기 (처음 한 번)**
1. GitHub Desktop으로 저장소를 GitHub에 올려요(Publish repository).
2. GitHub 저장소 → **Settings → Pages → Source: GitHub Actions**를 골라요.
3. `main`에 push하면 `.github/workflows/pages.yml`이 빌드해서 배포해요.
4. 몇 분 뒤 `https://<GitHub 아이디>.github.io/<저장소 이름>/`에서 열려요.

**휴대폰에서**
- **홈 화면에 추가**
  - iPhone Safari: 공유 → *홈 화면에 추가*
  - Android Chrome: ⋮ → *앱 설치* 또는 *홈 화면에 추가*
  - 앱처럼 열리고, 한 번 연 화면은 오프라인에서도 열려요.
- **카카오톡 대화 가져오기**
  - iPhone: 카카오톡 채팅방 → ≡ → 설정 → *대화 내용 내보내기* → *텍스트만* → 공유 화면에서 *파일에 저장* → Recall *데이터 관리 → 파일 선택*
  - Android: Recall을 홈 화면에 추가해 두었다면, 내보내기 공유 화면에서 **Recall**을 바로 고를 수 있어요(Web Share Target). 파일 선택으로 골라도 돼요.
- **의미 검색**
  - 휴대폰에서는 처음에 **키워드 검색**으로 시작해요. 모델 파일(약 120MB)을 모바일 데이터로 몰래 받지 않기 위해서예요.
  - 검색 화면의 *의미 검색 켜기*를 누르면 그때 받아요(Wi-Fi 권장).
- **데이터는 기기마다 따로**예요. 컴퓨터에서 가져온 대화는 휴대폰에 없어요. 휴대폰에서 따로 가져와야 해요.

**로컬에서 먼저 확인하기**: 같은 Wi-Fi에서 `npm run dev -w @recall/search -- --hostname 0.0.0.0`을 실행하고, 휴대폰으로 `http://<내 컴퓨터 IP>:3000`을 열어요. 이 경우 http라서 오프라인·홈 화면 앱(서비스 워커) 기능은 빠져요.

## 2. Recall Guard — 휴대폰 웹 브라우저

`npm run build:guard`는 확장을 세 가지로 빌드해요.

| 폴더 | 대상 |
| --- | --- |
| `apps/guard/dist` | Chrome·Edge (데스크톱) |
| `apps/guard/dist-firefox` | Firefox 데스크톱 + **Firefox for Android** |
| `apps/guard/dist-safari` | Safari macOS + **iPhone·iPad** (Xcode로 감싸야 함) |

### Android — Firefox for Android
1. 휴대폰에 Firefox를 설치해요.
2. Firefox 설정 → *Firefox 정보*를 5번 눌러 개발자 메뉴를 켜요. 그다음 설정 → **USB를 통한 원격 디버깅**을 켜요.
3. 휴대폰에서 개발자 옵션 → USB 디버깅을 켜고, USB로 컴퓨터에 연결해요.
4. 컴퓨터에 Android 플랫폼 도구(`adb`)를 설치하고, 저장소 루트에서 실행해요.

   ```bash
   npx -w @recall/guard web-ext run --target=firefox-android --source-dir dist-firefox --firefox-apk org.mozilla.firefox --android-device <adb devices에 나온 ID>
   ```

5. 휴대폰 Firefox에서 instagram.com에 **직접** 로그인해요. 메뉴 → *확장 기능* → Recall Guard에서 상태를 볼 수 있어요.

이 방법은 **임시 설치**라서 Firefox를 다시 켜면 빠져요. 계속 쓰려면 `npm run package:firefox -w @recall/guard`로 만든 zip을 addons.mozilla.org에 올려 Mozilla 서명을 받아야 해요(계정 필요, 직접 진행).

### iPhone·iPad — Safari 웹 확장 (🧪 이 저장소에서 아직 빌드하지 않음)

iPhone Safari 확장은 **앱 안에 넣어서** 설치해야 해요. 그래서 Mac에 Xcode가 필요해요(App Store에서 무료).

1. Xcode를 설치하고 한 번 실행해요.
2. 저장소 루트에서 실행해요.

   ```bash
   xcrun safari-web-extension-converter apps/guard/dist-safari --app-name "Recall Guard" --bundle-identifier dev.recall.guard --swift --ios-only
   ```

3. 열린 Xcode 프로젝트에서 *Signing & Capabilities* → Team에 본인 Apple ID를 넣어요.
4. iPhone을 USB로 연결하고 ▶ 실행해요. iPhone에 개발자 모드를 켜야 해요.
5. iPhone *설정 → 앱 → Safari → 확장 프로그램 → Recall Guard*를 켜고, instagram.com 접근을 허용해요.

무료 Apple ID로 설치한 앱은 7일 뒤 다시 설치해야 해요. 이 저장소의 개발 환경에는 Xcode가 없어서, Safari 빌드는 Chrome과 같은 코드를 `browser.*` API로 묶은 것까지만 만들었어요. **실제 iPhone에서는 아직 확인하지 않았어요.**

### 휴대폰에서 달라지는 점
- **탭**: 보호 대상 버튼을 탭하면 막고 안내 창을 띄워요. 버튼 위에서 시작한 **스크롤은 막지 않아요**(손가락이 10px 넘게 움직이면 탭이 아니라 스크롤로 봐요).
- **두 번 탭 좋아요**: 휴대폰 Instagram은 dblclick 대신 탭 두 번을 직접 세요. Guard는 350ms 안에 40px 안쪽을 다시 탭하면 두 번째 탭을 사이트보다 먼저 막아요. DM 메시지 두 번 탭 반응도 같아요.
  - 첫 번째 탭은 사이트에 그대로 전달돼요(사진 한 번 탭은 그 자체로는 좋아요가 아니에요).
- **검증 상태**: 합성 페이지와 Chromium 모바일 에뮬레이션(실제 터치 이벤트)에서만 확인했어요. 실제 휴대폰 Instagram 마크업으로는 아직 확인하지 않았어요. 그래서 팝업은 계속 "실제 사이트 검증 전"으로 표시해요.

## 3. Telegram 봇 — 컴퓨터를 꺼도 휴대폰에서 검색

봇 검색은 원래 휴대폰 Telegram 앱에서 돼요. 다만 봇 프로그램이 켜져 있어야 해요. 항상 켜 두는 방법은 세 가지예요. 자세한 내용은 [apps/telegram-bot/README.md](../apps/telegram-bot/README.md#항상-켜-두기--휴대폰에서-언제든-검색)에 있어요.
- **A. 집 컴퓨터를 켜 둔 채 실행**: `caffeinate -is npm run bot`
- **B. 서버에서 Docker로 실행**: `deploy/telegram-bot/Dockerfile`
- **C. Linux 서버에서 systemd로 실행**: `deploy/telegram-bot/recall-telegram-bot.service`

서버에 두면 기록이 서버에 저장돼요. 파일은 암호화돼 있지만 키도 같은 서버에 있어야 해요. 그래서 서버 관리자로부터는 보호되지 않아요.

## 검증 기록 (2026-12-16)

| 항목 | 방법 | 결과 |
| --- | --- | --- |
| 웹앱: 하위 경로(`/recall/`) 정적 빌드, manifest·아이콘·서비스 워커 | Pixel 7 에뮬레이션 + GitHub Pages 흉내 로컬 서버 | ✅ |
| 웹앱: 휴대폰 기본값은 모델 미다운로드, *의미 검색 켜기* 안내 | 위와 같음 (Hugging Face 요청 0건 확인) | ✅ |
| 웹앱: 공유로 받은 파일 → 서비스 워커 → 데이터 관리에서 가져오기 → 임시 캐시 삭제 | 위와 같음 (POST `share-target`) | ✅ |
| 웹앱: 오프라인에서 화면 열림 | 위와 같음 | ✅ |
| 웹앱: 가로 넘침 없음, 메뉴 한 줄 | iPhone 13·Pixel 7 폭 | ✅ |
| Guard: 탭·스크롤·두 번 탭·DM 두 번 탭 (단위 테스트) | happy-dom TouchEvent | ✅ 7개 추가, 전체 32/32 |
| Guard: 실제 터치 이벤트 (Chromium 모바일 에뮬레이션, 확장 설치) | Playwright `tap`·`touchscreen` | ✅ 3개 추가, 전체 14/14 |
| Guard: Firefox 빌드 검사 | Mozilla `web-ext lint` | ✅ 오류·경고 0 |
| Guard: 실제 Android Firefox / iPhone Safari | — | ⏳ 사용자 기기에서 확인 필요 |
| 봇: 컨테이너 실행 방식(`node --import tsx`) | 로컬 실행 | ✅ |
| 봇: Dockerfile의 `npm ci`가 lockfile과 맞는지 | 같은 파일만 둔 폴더에서 dry-run | ✅ |
| 봇: Docker 이미지 빌드·실행 | — | ⏳ 이 컴퓨터에 Docker 없음 |
