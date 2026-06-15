# ---- Build stage: compile TypeScript ----
FROM node:20-slim AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Runtime stage: native ffmpeg + prod deps only ----
FROM node:20-slim
WORKDIR /app

# ffmpeg + ffprobe (native, multi-threaded) for analysis and cutting.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY --from=builder /app/lib ./lib

# Cloud Run injects PORT (default 8080); the app reads it.
EXPOSE 8080
CMD ["node", "lib/index.js"]
