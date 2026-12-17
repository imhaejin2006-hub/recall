# Recall for iPhone

카카오톡 → 대화 내용 내보내기 → 공유 → **Recall** 로 대화를 바로 가져와 검색하는 iPhone 앱.

- **Recall 앱**: Recall Search 웹앱을 앱 안에 넣고, 앱 안의 작은 서버(127.0.0.1:47821, 기기 밖에서 접속 불가)로 띄운다.
  대화 데이터는 이 앱 안(IndexedDB)에만 저장된다.
- **RecallShare (공유 확장)**: 공유받은 파일(.txt/.csv/.zip 등)을 앱과 함께 쓰는 App Group 폴더에 넣고 앱을 연다.
  웹앱이 가져온 뒤 바로 지운다.

## 빌드·설치

```bash
npm run build:ios-web        # 저장소 맨 위에서: 웹앱을 apps/ios/WebBundle/site 로 빌드
open apps/ios/Recall.xcodeproj
```

Xcode에서 Signing & Capabilities 의 Team 을 내 Apple 계정(Personal Team)으로 고르고, 연결한 iPhone 을 골라 실행한다.
처음 설치 뒤 iPhone **설정 → 일반 → VPN 및 기기 관리**에서 개발자를 신뢰해야 열린다.
무료 계정은 7일마다 다시 설치해야 한다(가져온 대화는 남는다).

## 확인한 것 (2026-12-17)

| 항목 | 결과 |
|---|---|
| 시뮬레이터(iPhone 13 mini, iOS 27.3) 실행·검색 화면 | 통과 |
| 파일 앱 → 공유 → Recall → 자동 가져오기(메시지 16개) → 검색 화면 | 통과 (시뮬레이터) |
| 실제 iPhone 13 mini 설치·실행 | 통과 |
| 실제 카카오톡 내보내기 → Recall | 미확인 (iPhone 카카오톡은 "텍스트만 보내기"가 메일 쓰기 화면으로 열림 → 첨부파일 공유 → Recall) |
