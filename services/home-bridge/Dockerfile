# Around You Home Bridge — runs on any always-on Linux/macOS/Windows (Docker) machine or NAS.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter @around-you/home-bridge...
WORKDIR /app/services/home-bridge
ENV BRIDGE_DATA_DIR=/data
VOLUME ["/data"]
USER node
CMD ["npx", "tsx", "src/main.ts"]
