# Recall Telegram 봇 컨테이너 — 컴퓨터를 꺼도 휴대폰에서 검색할 수 있게 서버에서 항상 실행한다.
#
# 빌드 (저장소 루트에서):  docker build -f deploy/telegram-bot/Dockerfile -t recall-telegram-bot .
# 실행:                    docker run -d --restart unless-stopped --env-file apps/telegram-bot/.env \
#                            -v recall-data:/data --name recall-bot recall-telegram-bot
#
# 비밀 값(토큰·암호화 키)은 이미지에 넣지 않는다 — 실행할 때 환경변수로만 준다.
FROM node:22-slim

WORKDIR /app

# 1) 의존성: 모노레포 lockfile 과 맞도록 모든 워크스페이스의 package.json 을 복사하고, 봇과 core 것만 설치
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/telegram-bot/package.json apps/telegram-bot/
COPY apps/search/package.json apps/search/
COPY apps/guard/package.json apps/guard/
RUN npm ci --workspace @recall/telegram-bot --workspace @recall/core --include-workspace-root --no-audit --no-fund

# 2) 소스
COPY tsconfig.base.json ./
COPY packages/core/src packages/core/src
COPY apps/telegram-bot/src apps/telegram-bot/src
COPY apps/telegram-bot/tsconfig.json apps/telegram-bot/

# 3) 데이터(암호화 저장소 + 의미 검색 모델 캐시)는 영구 볼륨 /data 에
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production \
    RECALL_DATA_FILE=/data/recall-telegram.enc \
    RECALL_MODEL_CACHE=/data/model-cache
VOLUME /data
USER node

# long polling 이라 열어 둘 포트가 없다
CMD ["node", "--import", "tsx", "apps/telegram-bot/src/main.ts"]
