# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@11
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @hysocial/web build

# shortcut: die API läuft weiter per tsx (Workspace-Pakete sind .ts), daher bleibt node_modules inkl. devDependencies im Image;
# upgrade auf gebündelte API, sobald die Image-Größe stört.
# Ein Image, zwei Befehle: start.sh (API + Web) und der Worker (siehe compose.yaml).
FROM node:22-bookworm-slim
ENV NODE_ENV=production DATA_DIR=/data
# ffmpeg/ffprobe für den Worker. sharp bringt libvips selbst mit (Lockfile: linux-x64 und linux-arm64, glibc).
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /app /app
RUN mkdir /data && chown node:node /data
COPY --chmod=755 docker/start.sh /usr/local/bin/start.sh
USER node
VOLUME /data
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "Promise.all([fetch('http://127.0.0.1:3001/api/health'),fetch('http://127.0.0.1:4321/')]).then(([a,w])=>process.exit(a.ok&&w.status<500?0:1),()=>process.exit(1))"
CMD ["start.sh"]
