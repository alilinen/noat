FROM node:24-alpine3.23 AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@8.7.6 --activate
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && node scripts/build/package-runtime.mjs
# Keep the matching Node release's notices when copying only its runtime binary.
RUN node --input-type=module -e "import {writeFile} from 'node:fs/promises'; const r=await fetch('https://raw.githubusercontent.com/nodejs/node/'+process.version+'/LICENSE',{signal:AbortSignal.timeout(30000),redirect:'error'}); if(!r.ok)throw Error('Node licence download failed'); const t=await r.text(); if(!t.startsWith('Node.js is licensed for use as follows:')||t.length>1000000)throw Error('Invalid Node licence'); await writeFile('/node-LICENSE',t);"

FROM build AS history-build
RUN node scripts/build/package-runtime.mjs --history-tools

FROM alpine:3.23 AS runtime-base
RUN apk upgrade --no-cache \
    && apk add --no-cache libstdc++ ca-certificates \
    && addgroup -g 1000 node \
    && adduser -D -u 1000 -G node node \
    && mkdir /data && chown node:node /data
# Node's musl build matches this Alpine version. JavaScript package managers and build
# tools stay in the builder; maintenance commands need only the Node runtime.
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /node-LICENSE /usr/local/share/doc/node/LICENSE
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NOAT_DATABASE_PATH=/data/rates.sqlite
WORKDIR /app
USER node

# This stage is built only when the operator explicitly invokes maintenance.
FROM runtime-base AS history-tools
COPY --from=history-build --chown=node:node /app/.runtime-history ./
ENTRYPOINT ["node", "scripts/history/backfill.ts"]

# Keep the ordinary web image last: docker build/compose use it by default.
FROM runtime-base AS runtime
COPY --from=build --chown=node:node /app/.runtime ./
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
