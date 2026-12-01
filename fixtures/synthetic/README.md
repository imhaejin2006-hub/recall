# 합성(가짜) 대화 데이터

이 폴더의 모든 대화·이름·계좌·장소는 테스트를 위해 **직접 지어낸 것**입니다. 실제 개인 대화는 저장소에 넣지 않습니다.

| 파일 | 형식 | 내용 |
| --- | --- | --- |
| `kakaotalk_pc_minji.txt` | KakaoTalk PC 내보내기 | 부산 여행 숙박비 의견 충돌, 학교 앞 맛집 추천, 빌린 돈 갚기, 수업 퀴즈 |
| `kakaotalk_mobile_team.txt` | KakaoTalk 모바일(Android) 내보내기 | 방학 중 첫 모임 날짜 결정, 역할 분담, 마감 지연 |
| `instagram/inbox/jiho_*/message_1.json` | Instagram JSON (모지바케 인코딩 재현) | 이별 대화, 물건 돌려주기 |
| `instagram/inbox/seoyeon_*/message_1.html` | Instagram HTML (`<script>` 포함 → 실행·추출되면 안 됨) | 제주 렌터카 비용 다툼(한/영 혼용), 책 돌려주기 |
| `eval-queries.json` | 평가용 질의 | 자연어 질문 → 정답 메시지 |

Instagram JSON은 `node scripts/make-instagram-fixtures.mjs` 로 다시 만들 수 있습니다.
