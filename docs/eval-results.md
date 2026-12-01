# 검색 품질 평가 — 합성 데이터

- 측정일: 2026-12-02
- 명령: `npm run eval` (`scripts/eval-search.ts`)
- 데이터: `fixtures/synthetic` 대화 4개(카카오톡 2, 인스타그램 2), 메시지 65개, 세그먼트 12개
- 질의: `fixtures/synthetic/eval-queries.json` 15개 (한국어 11, 영어 4). 정답 = 특정 원문 메시지를 포함한 세그먼트
- 모델: `Xenova/multilingual-e5-small` (q8, Node에서 Transformers.js로 실행)
- 지표: 제안서 14.1 — 상위 5개 결과 안에 정답이 있는 비율

## 결과

| 방식 | Top-1 | Top-5 |
| --- | --- | --- |
| 키워드 전용 (BM25 + 메타데이터) | 6/15 (40%) | 9/15 (60%) |
| 하이브리드 (의미 60% + 키워드 20% + 메타데이터 20%) | 10/15 (67%) | 15/15 (100%) |

Telegram 합성 대화와 질의 3개를 추가한 뒤(18문항): 키워드 Top-1 8/18(44%)·Top-5 11/18(61%), 하이브리드 Top-1 13/18(72%)·Top-5 18/18(100%). Telegram 질의 3개는 하이브리드에서 모두 1위.

| 질의 | 키워드 순위 | 하이브리드 순위 |
| --- | --- | --- |
| 여행 계획하면서 숙박비 때문에 의견이 갈렸던 대화 | 1 | 1 |
| Find the conversation where we disagreed about accommodation costs while planning our trip | – | 2 |
| 학교 근처 맛집 추천받았던 거 | 1 | 1 |
| When did my friend recommend that restaurant near the university? | – | 1 |
| 빌린 돈 갚겠다고 했던 메시지 | – | 1 |
| 방학 때 언제 만날지 정했던 대화 | 1 | 1 |
| Find the discussion where we decided to meet during the summer vacation | – | 3 |
| 헤어지자고 얘기했던 대화 | 4 | 1 |
| Find the conversation where we discussed breaking up | – | 4 |
| 제주도 차 빌리는 돈으로 싸웠던 거 | 3 | 1 |
| when did we argue about the rental car | 1 | 1 |
| 빌려간 책 돌려달라고 했던 메시지 | 1 | 1 |
| 조별과제 역할 나눈 거 | – | 3 |
| 데이터 수집이 늦어져서 사과한 대화 | 3 | 3 |
| 퀴즈 시험 범위 알려준 대화 | 1 | 1 |

## 해석과 한계

- 영어 질문으로 한국어 대화를 찾는 경우(교차 언어)와 원문에 없는 단어로 설명한 경우("빌린 돈 갚겠다" ↔ "알바비 들어오면 이체할게")에서 의미 검색이 키워드 검색의 빈틈을 메웠어요.
- 세그먼트가 12개뿐이라 무작위로 골라도 Top-5 확률이 높아요(약 42%). **이 결과는 파이프라인이 의도대로 동작한다는 확인일 뿐, 제안서의 목표(85%)를 달성했다는 근거가 아니에요.** 실제 평가는 더 크고 다양한 합성·동의 데이터와 사용자 과제(14.6 A/B 테스트)로 해야 해요.
- 질의와 데이터를 같은 사람이 만들었기 때문에 낙관적으로 편향됐을 수 있어요.
